// Thin Claude wrapper: disk cache, never throws, structured output via tool use + zod.
import Anthropic from "@anthropic-ai/sdk";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

export const MODEL_SMART = process.env.MODEL_SMART || "claude-sonnet-5-5";
export const MODEL_FAST = process.env.MODEL_FAST || "claude-haiku-5-5";

type Params = Anthropic.Beta.MessageCreateParamsNonStreaming;
export type Msg = Anthropic.Beta.BetaMessage;
export type MsgParam = Anthropic.Beta.BetaMessageParam;
export type Block = Anthropic.Beta.BetaContentBlockParam;

let client: Anthropic | null = null;

export function llmAvailable(): boolean {
  if (process.env.STANLEY_OFFLINE === "1") return false;
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

function cacheDir(): string {
  if (process.env.STANLEY_CACHE_DIR) return process.env.STANLEY_CACHE_DIR;
  const cwd = process.cwd();
  if (path.basename(cwd) === "ai") return path.join(cwd, ".cache");
  if (fs.existsSync(path.join(cwd, "ai", "src"))) return path.join(cwd, "ai", ".cache");
  if (fs.existsSync(path.join(cwd, "..", "ai", "src"))) return path.join(cwd, "..", "ai", ".cache");
  return path.join(cwd, ".stanley-cache");
}

// Stable JSON (sorted keys) so the cache key only depends on content.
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

function cacheKey(params: Params): string {
  const { model, ...rest } = params;
  return createHash("sha256").update(`${model}\n${stable(rest)}`).digest("hex");
}

function readCache(key: string): Msg | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(cacheDir(), `${key}.json`), "utf8")) as Msg;
  } catch {
    return null;
  }
}

function writeCache(key: string, msg: Msg): void {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    fs.writeFileSync(path.join(cacheDir(), `${key}.json`), JSON.stringify(msg));
  } catch {
    // Read-only filesystem (e.g. serverless): caching is best effort.
  }
}

/** One Messages API call. Returns null on any failure; callers fall back. */
export async function callModel(params: Params): Promise<Msg | null> {
  const key = cacheKey(params);
  const cached = readCache(key);
  if (cached) return cached;
  if (!llmAvailable()) return null;

  client ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });
  const withFallback: Params = params.model.startsWith("claude-sonnet-5-5")
    ? { ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
    : params;
  try {
    const msg = await client.beta.messages.create(withFallback);
    if (msg.stop_reason === "refusal") return null;
    writeCache(key, msg);
    return msg;
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) console.warn("[stanley] rate limited; using fallback");
    else if (err instanceof Anthropic.APIError) console.warn(`[stanley] API error ${err.status}: ${err.message}`);
    else console.warn("[stanley] LLM call failed:", (err as Error).message);
    return null;
  }
}

export function textOf(msg: Msg): string {
  return msg.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

export function toolInputSchema(schema: z.ZodType): Anthropic.Beta.BetaTool.InputSchema {
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json as Anthropic.Beta.BetaTool.InputSchema;
}

/**
 * Structured output: ask the model to call `toolName` once, validate with zod,
 * retry once with the validation error, then return null (caller falls back).
 */
export async function structured<T>(opts: {
  model: string;
  system: string;
  content: string | Block[];
  toolName: string;
  toolDescription: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
  effort?: "low" | "medium" | "high";
}): Promise<T | null> {
  const tool: Anthropic.Beta.BetaTool = {
    name: opts.toolName,
    description: opts.toolDescription,
    input_schema: toolInputSchema(opts.schema),
  };
  const userContent: Block[] =
    typeof opts.content === "string" ? [{ type: "text", text: opts.content }] : [...opts.content];
  userContent.push({ type: "text", text: `Answer by calling the ${opts.toolName} tool exactly once.` });
  const messages: MsgParam[] = [{ role: "user", content: userContent }];

  for (let attempt = 0; attempt < 2; attempt++) {
    const msg = await callModel({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 4000,
      system: opts.system,
      output_config: { effort: opts.effort ?? "low" },
      tools: [tool],
      tool_choice: { type: "auto" },
      messages,
    });
    if (!msg) return null;
    const call = msg.content.find(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === opts.toolName,
    );
    const parsed = call ? opts.schema.safeParse(call.input) : null;
    if (parsed?.success) return parsed.data;

    messages.push({ role: "assistant", content: msg.content as Block[] });
    const problem = parsed ? z.prettifyError(parsed.error) : `You did not call ${opts.toolName}.`;
    messages.push({
      role: "user",
      content: call
        ? [{ type: "tool_result", tool_use_id: call.id, is_error: true, content: `Invalid input:\n${problem}` }]
        : [{ type: "text", text: `${problem} Call ${opts.toolName} now.` }],
    });
  }
  return null;
}
