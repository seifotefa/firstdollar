// LLM access for FirstDollar. Never throws: callers get null and fall back.
// Backends (LLM_BACKEND):
//   claude-code (default)  local `claude -p` CLI, uses the developer's Claude Code login, no API key
//   codex                  local `codex exec` CLI
//   api                    Anthropic API via ANTHROPIC_API_KEY (for a deployed server)
// Every call is cached on disk by sha256(backend + model + prompt + input) in ai/.cache.
import Anthropic from "@anthropic-ai/sdk";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

export const MODEL_SMART = process.env.MODEL_SMART || "claude-sonnet-5-5";
export const MODEL_FAST = process.env.MODEL_FAST || "claude-haiku-5-5";
export type Backend = "claude-code" | "codex" | "api";
// Local default: claude -p. Deployed builds (no claude CLI) use the API: set LLM_BACKEND=api + ANTHROPIC_API_KEY.
export const LLM_BACKEND: Backend =
  (process.env.LLM_BACKEND as Backend) || (process.env.VERCEL && process.env.ANTHROPIC_API_KEY ? "api" : "claude-code");
const CONCURRENCY = Number(process.env.LLM_CONCURRENCY) || 4;
const CLI_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS) || 240_000;
type Effort = "low" | "medium" | "high";

// ---------- availability ----------

let binaryOk: boolean | undefined;
let warned = false;

/** Which backend is usable, and if none, why (one clear sentence). */
export function llmStatus(): { ok: boolean; backend: Backend; reason?: string } {
  if (process.env.FIRSTDOLLAR_OFFLINE === "1") return { ok: false, backend: LLM_BACKEND, reason: "FIRSTDOLLAR_OFFLINE=1" };
  if (LLM_BACKEND === "api") {
    return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN
      ? { ok: true, backend: "api" }
      : { ok: false, backend: "api", reason: "LLM_BACKEND=api but ANTHROPIC_API_KEY is not set" };
  }
  const bin = LLM_BACKEND === "codex" ? "codex" : "claude";
  binaryOk ??= spawnSync(bin, ["--version"], { stdio: "ignore" }).status === 0;
  return binaryOk
    ? { ok: true, backend: LLM_BACKEND }
    : { ok: false, backend: LLM_BACKEND, reason: `the \`${bin}\` CLI is not installed here; on a server set LLM_BACKEND=api and ANTHROPIC_API_KEY` };
}

export function llmAvailable(): boolean {
  const s = llmStatus();
  if (!s.ok && !warned && process.env.FIRSTDOLLAR_OFFLINE !== "1") {
    warned = true;
    console.warn(`[firstdollar] No LLM backend: ${s.reason}. Falling back to deterministic answers (no interview extraction, no generated ideas).`);
  }
  return s.ok;
}

// ---------- cache ----------

function cacheDir(): string {
  if (process.env.FIRSTDOLLAR_CACHE_DIR) return process.env.FIRSTDOLLAR_CACHE_DIR;
  const cwd = process.cwd();
  if (path.basename(cwd) === "ai" && fs.existsSync(path.join(cwd, "src"))) return path.join(cwd, ".cache");
  if (fs.existsSync(path.join(cwd, "ai", "src"))) return path.join(cwd, "ai", ".cache");
  if (fs.existsSync(path.join(cwd, "..", "ai", "src"))) return path.join(cwd, "..", "ai", ".cache");
  return path.join(cwd, ".firstdollar-cache");
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

const hash = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

function cached<T>(key: string): T | undefined {
  try {
    return (JSON.parse(fs.readFileSync(path.join(cacheDir(), `${key}.json`), "utf8")) as { value: T }).value;
  } catch {
    return undefined;
  }
}

function store(key: string, value: unknown): void {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    fs.writeFileSync(path.join(cacheDir(), `${key}.json`), JSON.stringify({ value }));
  } catch {
    // read-only filesystem: caching is best effort
  }
}

// ---------- concurrency ----------

let active = 0;
const waiting: (() => void)[] = [];
async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= CONCURRENCY) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

// ---------- one raw call per backend ----------

type Call = {
  model: string;
  system: string;
  prompt: string;
  images?: string[]; // local file paths
  jsonSchema?: Record<string, unknown>;
  effort?: Effort;
  maxTokens?: number;
};
type Raw = { text: string; json?: unknown };

function run(cmd: string, args: string[], input: string, cwd: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), CLI_TIMEOUT_MS);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: String(err) });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

async function viaClaudeCode(c: Call): Promise<Raw | null> {
  // Isolated from the developer's setup: temp cwd (no CLAUDE.md), no settings/hooks, no MCP, no tools
  // except Read for attached images.
  const dirs = [...new Set((c.images ?? []).map((p) => path.dirname(path.resolve(p))))];
  const args = [
    "-p",
    "--output-format", "json",
    "--no-session-persistence",
    "--setting-sources", "",
    "--strict-mcp-config",
    "--model", c.model,
    "--system-prompt", c.system,
    ...(c.effort ? ["--effort", c.effort] : []),
    ...(c.jsonSchema ? ["--json-schema", JSON.stringify(c.jsonSchema)] : []),
    ...(dirs.length ? ["--tools", "Read", "--allowed-tools", "Read", "--add-dir", ...dirs] : ["--tools", ""]),
  ];
  const prompt = c.images?.length
    ? `${c.prompt}\n\nRead these image files with the Read tool before answering:\n${c.images.map((p) => path.resolve(p)).join("\n")}`
    : c.prompt;
  const res = await run("claude", args, prompt, os.tmpdir());
  if (res.code !== 0) {
    console.warn(`[firstdollar] claude -p exited ${res.code}: ${(res.stderr || res.stdout).slice(0, 300)}`);
    return null;
  }
  try {
    const out = JSON.parse(res.stdout) as { is_error?: boolean; result?: string; structured_output?: unknown };
    if (out.is_error) {
      console.warn(`[firstdollar] claude -p error: ${String(out.result).slice(0, 300)}`);
      return null;
    }
    return { text: out.result ?? "", json: out.structured_output };
  } catch {
    return null;
  }
}

async function viaCodex(c: Call): Promise<Raw | null> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "firstdollar-codex-"));
  try {
    const outFile = path.join(dir, "last.txt");
    const args = ["exec", "--skip-git-repo-check", "--sandbox", "read-only", "-C", dir, "-o", outFile];
    if (process.env.CODEX_MODEL) args.push("-m", process.env.CODEX_MODEL);
    for (const img of c.images ?? []) args.push("-i", path.resolve(img));
    if (c.jsonSchema) {
      const schemaFile = path.join(dir, "schema.json");
      fs.writeFileSync(schemaFile, JSON.stringify(c.jsonSchema));
      args.push("--output-schema", schemaFile);
    }
    args.push("-");
    const res = await run("codex", args, `${c.system}\n\n${c.prompt}`, dir);
    if (res.code !== 0 || !fs.existsSync(outFile)) {
      console.warn(`[firstdollar] codex exec exited ${res.code}: ${res.stderr.slice(0, 300)}`);
      return null;
    }
    const text = fs.readFileSync(outFile, "utf8").trim();
    let json: unknown;
    if (c.jsonSchema) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }
    return { text, json };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

let apiClient: Anthropic | null = null;
async function viaApi(c: Call): Promise<Raw | null> {
  apiClient ??= new Anthropic({ timeout: 120_000, maxRetries: 1 });
  const content: Anthropic.ContentBlockParam[] = [];
  for (const img of c.images ?? []) {
    const ext = path.extname(img).toLowerCase();
    const media_type = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/jpeg";
    content.push({ type: "image", source: { type: "base64", media_type, data: fs.readFileSync(img).toString("base64") } });
  }
  content.push({ type: "text", text: c.prompt });
  const tool = c.jsonSchema
    ? ({ name: "respond", description: "Give the answer.", input_schema: c.jsonSchema as Anthropic.Tool.InputSchema } as Anthropic.Tool)
    : null;
  if (tool) content.push({ type: "text", text: "Answer by calling the respond tool exactly once." });
  try {
    const msg = await apiClient.messages.create({
      model: c.model,
      max_tokens: c.maxTokens ?? 16000,
      system: c.system,
      ...(c.effort ? { output_config: { effort: c.effort } } : {}),
      ...(tool ? { tools: [tool], tool_choice: { type: "auto" as const } } : {}),
      messages: [{ role: "user", content }],
    });
    if (msg.stop_reason === "refusal") return null;
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
    const call = msg.content.find((b) => b.type === "tool_use");
    return { text, json: call && call.type === "tool_use" ? call.input : undefined };
  } catch (err) {
    if (err instanceof Anthropic.APIError) console.warn(`[firstdollar] API error ${err.status}: ${err.message}`);
    else console.warn("[firstdollar] API call failed:", (err as Error).message);
    return null;
  }
}

async function rawCall(c: Call): Promise<Raw | null> {
  const imageHashes = (c.images ?? []).map((p) => {
    try {
      return hash(fs.readFileSync(p));
    } catch {
      return `missing:${p}`;
    }
  });
  const key = hash(`${LLM_BACKEND}\n${c.model}\n${stable({ ...c, images: imageHashes, model: undefined })}`);
  const hit = cached<Raw>(key);
  if (hit) return hit;
  if (!llmAvailable()) return null;
  const res = await limited(() => (LLM_BACKEND === "codex" ? viaCodex(c) : LLM_BACKEND === "api" ? viaApi(c) : viaClaudeCode(c)));
  if (res) store(key, res);
  return res;
}

// ---------- public ----------

export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json;
}

/** Free-text answer, or null. */
export async function complete(opts: { model: string; system: string; content: string; images?: string[]; effort?: Effort }): Promise<string | null> {
  const res = await rawCall({ model: opts.model, system: opts.system, prompt: opts.content, images: opts.images, effort: opts.effort });
  return res?.text.trim() || null;
}

/**
 * Structured output: JSON schema from zod, validated with zod, one retry with the
 * validation error, then null (caller falls back).
 */
export async function structured<T>(opts: {
  model: string;
  system: string;
  content: string;
  images?: string[];
  toolName: string;
  toolDescription: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
  effort?: Effort;
}): Promise<T | null> {
  const jsonSchema = jsonSchemaOf(opts.schema);
  let prompt = `${opts.content}\n\nTask: ${opts.toolDescription}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await rawCall({
      model: opts.model,
      system: opts.system,
      prompt,
      images: opts.images,
      jsonSchema,
      effort: opts.effort ?? "low",
      maxTokens: opts.maxTokens,
    });
    if (!res) return null;
    let candidate = res.json;
    if (candidate === undefined) {
      try {
        candidate = JSON.parse(res.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        candidate = undefined;
      }
    }
    const parsed = opts.schema.safeParse(candidate);
    if (parsed.success) return parsed.data;
    const problem = candidate === undefined ? "No JSON object was returned." : z.prettifyError(parsed.error);
    prompt = `${opts.content}\n\nTask: ${opts.toolDescription}\n\nYour previous answer was invalid:\n${problem}\nReturn a corrected JSON object.`;
  }
  return null;
}
