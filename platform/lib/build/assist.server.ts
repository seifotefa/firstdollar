/**
 * Server side of the editor assist.
 *
 * TEMPORARY BRIDGE. Every LLM call belongs to ai-agent (/ai). Until ai ships
 * `editorAssist(req: AssistRequest): Promise<AssistResponse | null>`, this
 * file makes the call itself through the same local `claude -p` backend ai
 * uses by default (LLM_BACKEND=claude-code), with the same isolation flags.
 * When ai's function lands, `assist()` below becomes a one-line call to it.
 * Deployed (LLM_BACKEND=api, no claude CLI): the Anthropic API, or any
 * Anthropic-compatible endpoint set by ANTHROPIC_BASE_URL (OpenRouter on Railway).
 */

import Anthropic from "@anthropic-ai/sdk";
import { spawn } from "node:child_process";
import os from "node:os";
import { TWO_VERSIONS, type AssistRequest, type AssistResponse } from "./assist";

export const MODEL = process.env.MODEL_SMART || "claude-sonnet-5-5";
export const MODEL_FAST = process.env.MODEL_FAST || "claude-haiku-5-5";
const TIMEOUT_MS = 120_000;

const SYSTEM = `You are the writing assistant inside First Dollar, an editor where a creator writes their first paid product (a PDF guide, template pack, mini-course workbook, coaching kit, workshop handout or community guide).

Your job is to help the creator get THEIR knowledge onto the page. You are an editor, not a ghostwriter.

Hard rules:
- Use only facts the creator gave: their interview, experience, what people said about them, the text on the page, and their answers. Never invent numbers, credentials, results, clients, quotes, studies or stories.
- When the writing needs a fact you don't have, write a gap in square brackets that says exactly what to add, like [ADD: how many hours a week you trained during your first year]. A gap is always better than a made-up detail.
- Write in the creator's voice: first person, plain words, short sentences, the way they talk in their own answers.
- No filler or hype. Never use: "in today's fast-paced world", "unlock", "game-changer", "delve", "journey", "elevate", "leverage" as a verb, "dive in", "it's important to note", "whether you're X or Y". No rhetorical questions as openers. No em dashes.
- Specific beats general. Steps beat advice. One idea per paragraph.
- HTML output uses only <p>, <h3>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>. No <h1> or <h2>, no classes, no markdown.`;

export function context(r: AssistRequest): string {
  const c = r.creator;
  const lines: string[] = [];
  lines.push(`PRODUCT: "${r.product.name}" (${r.product.format}${r.product.price ? `, $${r.product.price}` : ""})`);
  if (r.product.target_segment) lines.push(`FOR: ${r.product.target_segment}`);
  if (r.product.thesis) lines.push(`WHY IT SELLS: ${r.product.thesis}`);
  lines.push(`\nCREATOR: ${[c.name, c.occupation].filter(Boolean).join(", ") || "unknown"}`);
  if (c.experience?.length) lines.push(`EXPERIENCE:\n${c.experience.map((e) => `- ${e}`).join("\n")}`);
  const interview = Object.entries(c.interview ?? {}).filter(([, v]) => v?.trim());
  if (interview.length) lines.push(`IN THEIR OWN WORDS (interview):\n${interview.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
  if (c.vouches?.length) lines.push(`WHAT PEOPLE WHO KNOW THEM SAID:\n${c.vouches.map((v) => `- "${v}"`).join("\n")}`);
  if (r.outline.length) lines.push(`\nDOCUMENT OUTLINE: ${r.outline.join(" | ")}`);
  if (r.section) lines.push(`\nCURRENT SECTION: ${r.section.heading}\n"""\n${r.section.text.slice(0, 6000) || "(empty)"}\n"""`);
  return lines.join("\n");
}

const TASK: Record<AssistRequest["action"], (r: AssistRequest) => string> = {
  tighten: (r) => `Rewrite the SELECTED TEXT shorter and sharper. Keep every fact and the creator's voice. Cut filler.\n\nSELECTED TEXT:\n"""\n${r.selection}\n"""`,
  concrete: (r) =>
    `Rewrite the SELECTED TEXT so every vague claim becomes specific. Use specifics from the creator's own material above. Where a specific is missing, put an [ADD: ...] gap naming exactly what to add.\n\nSELECTED TEXT:\n"""\n${r.selection}\n"""`,
  expand: (r) =>
    `Develop the SELECTED TEXT into a fuller passage (about 2x longer): add the steps, the example, the why. Use only the creator's material; use [ADD: ...] gaps for anything you'd need to know.\n\nSELECTED TEXT:\n"""\n${r.selection}\n"""`,
  simplify: (r) => `Rewrite the SELECTED TEXT in plainer words and shorter sentences. Same meaning.\n\nSELECTED TEXT:\n"""\n${r.selection}\n"""`,
  fix: (r) => `Fix spelling, grammar and punctuation in the SELECTED TEXT. Change nothing else.\n\nSELECTED TEXT:\n"""\n${r.selection}\n"""`,
  continue: (r) =>
    `Write the next one or two paragraphs that follow the TEXT BEFORE THE CURSOR, in the same voice, moving the section forward. Use [ADD: ...] gaps instead of inventing facts.\n\nTEXT BEFORE THE CURSOR:\n"""\n${(r.before ?? "").slice(-3000)}\n"""`,
  custom: (r) =>
    `Do what the creator asks. Apply it to the SELECTED TEXT if there is one, otherwise write new content for the current section.\n\nCREATOR'S INSTRUCTION: ${r.instruction}\n${r.selection ? `\nSELECTED TEXT:\n"""\n${r.selection}\n"""` : ""}`,
  questions: () =>
    `The creator is writing the CURRENT SECTION. Ask them 3 to 5 short questions whose answers would give you everything needed to write it in their voice: their real story, steps, numbers, mistakes, examples. Don't ask what the material above already answers. One question each, plain words, under 20 words.`,
  draft: (r) =>
    `Write the CURRENT SECTION using ONLY the creator's answers below (plus their material above). Keep their phrasing where it's good. Structure it for a reader: short paragraphs, a list where there are steps. Don't repeat the section heading. Use [ADD: ...] gaps for anything their answers don't cover.\n\nTHEIR ANSWERS:\n${(r.answers ?? []).map((x) => `Q: ${x.q}\nA: ${x.a}`).join("\n\n")}`,
  autofill: (r) =>
    `Write the CURRENT SECTION in full, ready to read, from the creator's material above: their interview, experience and what people said. ${r.note ? `The writer's note says what this section is for: "${r.note}". ` : ""}Write it for the reader, in the creator's voice: short paragraphs, a list where there are steps, 150 to 350 words. Don't repeat the section heading.\n\nFacts about the creator (their results, numbers, stories, clients) must come from their material. Practical how-to advice on the topic doesn't need a source: write it. Use at most 2 [ADD: ...] gaps, only where a personal fact would clearly make the section stronger. Otherwise write around what's missing.`,
  review: () =>
    `Review the CURRENT SECTION like a tough editor who wants it to sell. Give 2 to 5 notes. Each note: what's weak (vague claims, no proof, no steps, too long, unclear who it's for) and what to do about it. Quote the exact words a note is about when it's about specific words. If the section is empty, say what it needs.`,
  options: (r) => {
    const what =
      r.field === "title"
        ? "the product's TITLE (short, specific, says the result; under 8 words)"
        : r.field === "subtitle"
          ? "the product's SUBTITLE (one line, the concrete result and who it's for; under 16 words)"
          : "the heading of the CURRENT SECTION (what the reader gets from it; under 9 words; no colon-stacked phrases)";
    return `Suggest 3 clearly different options for ${what}. Use the creator's own words and facts where they fit. No hype, no clickbait, no numbers they didn't give. Return them as 3 separate strings in the \`options\` array, one option per string.${r.current ? `\n\nCURRENT: "${r.current}" (don't repeat it)` : ""}`;
  },
  outline: () =>
    `Plan the sections of this product so it delivers the promise, built around what this creator actually knows. 5 to 8 sections. For each: a heading the reader would want to read (no "Introduction"/"Conclusion"), its purpose in one line, and 2 or 3 questions that get the creator's own material for it.`,
};

const list = (n: number) => ({ type: "array", items: { type: "string" }, minItems: 1, maxItems: n });
const SCHEMAS: Record<"text" | "text2" | "options" | "questions" | "notes" | "outline", Record<string, unknown>> = {
  text: { type: "object", properties: { versions: list(1) }, required: ["versions"], additionalProperties: false },
  text2: { type: "object", properties: { versions: list(2) }, required: ["versions"], additionalProperties: false },
  options: { type: "object", properties: { options: list(3) }, required: ["options"], additionalProperties: false },
  questions: {
    type: "object",
    properties: { questions: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 } },
    required: ["questions"],
    additionalProperties: false,
  },
  notes: {
    type: "object",
    properties: {
      notes: {
        type: "array",
        items: { type: "object", properties: { quote: { type: "string" }, note: { type: "string" } }, required: ["note"], additionalProperties: false },
        minItems: 1,
        maxItems: 5,
      },
    },
    required: ["notes"],
    additionalProperties: false,
  },
  outline: {
    type: "object",
    properties: {
      sections: {
        type: "array",
        items: {
          type: "object",
          properties: {
            heading: { type: "string" },
            purpose: { type: "string" },
            prompts: { type: "array", items: { type: "string" } },
          },
          required: ["heading", "purpose", "prompts"],
          additionalProperties: false,
        },
        minItems: 3,
        maxItems: 8,
      },
    },
    required: ["sections"],
    additionalProperties: false,
  },
};

const kindOf = (a: AssistRequest["action"]) =>
  a === "questions" ? "questions" : a === "review" ? "notes" : a === "outline" ? "outline" : a === "options" ? "options" : "text";

/** Keeps only the tags the editor accepts; drops attributes. */
export function cleanHtml(html: string): string {
  const allowed = new Set(["p", "h3", "ul", "ol", "li", "strong", "em", "blockquote", "br"]);
  return html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*h[12]\b/gi, "<h3")
    .replace(/<\s*\/\s*h[12]\s*>/gi, "</h3>")
    .replace(/<\s*(\/?)\s*([a-z0-9]+)[^>]*>/gi, (_, slash: string, tag: string) =>
      allowed.has(tag.toLowerCase()) ? `<${slash}${tag.toLowerCase()}>` : "",
    )
    .replace(/—/g, ", ")
    .trim();
}

export async function assist(req: AssistRequest): Promise<AssistResponse | null> {
  const kind = kindOf(req.action);
  const quick = ["fix", "simplify", "tighten", "options"].includes(req.action);
  const two = TWO_VERSIONS.includes(req.action);
  const out = await claude({
    model: quick ? MODEL_FAST : MODEL,
    prompt: `${context(req)}\n\nTASK:\n${TASK[req.action](req)}${two ? "\n\nGive 2 versions that differ in approach (for example one shorter, one fuller), each as HTML in `versions`." : "\n\nPut the HTML in `versions` as a single item."}`,
    schema: SCHEMAS[kind === "text" && two ? "text2" : kind],
  });
  if (!out || typeof out !== "object") return null;
  const o = out as Record<string, unknown>;
  switch (kind) {
    case "text": {
      const versions = Array.isArray(o.versions) ? (o.versions as unknown[]).filter((v): v is string => typeof v === "string" && Boolean(v.trim())).map(cleanHtml) : [];
      return versions.length ? { kind: "text", versions } : null;
    }
    case "options": {
      const options = Array.isArray(o.options) ? (o.options as unknown[]).filter((v): v is string => typeof v === "string").map((v) => v.replace(/<[^>]+>/g, "").replace(/^["“]|["”]$/g, "").trim()).filter(Boolean) : [];
      return options.length ? { kind: "options", options } : null;
    }
    case "questions":
      return Array.isArray(o.questions) ? { kind: "questions", questions: (o.questions as string[]).filter(Boolean) } : null;
    case "notes":
      return Array.isArray(o.notes) ? { kind: "notes", notes: o.notes as { quote?: string; note: string }[] } : null;
    case "outline":
      return Array.isArray(o.sections) ? { kind: "outline", sections: o.sections as { heading: string; purpose: string; prompts: string[] }[] } : null;
  }
}

let apiClient: Anthropic | null = null;

/** The same call through the API: the schema becomes a forced tool. */
async function viaApi({ model, prompt, schema, system }: { model: string; prompt: string; schema: Record<string, unknown>; system: string }): Promise<unknown> {
  apiClient ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  try {
    // Some models behind OpenRouter reject a forced tool_choice, so it's "auto" plus an instruction,
    // with the reply's JSON text as the fallback.
    const msg = await apiClient.messages.create({
      model,
      max_tokens: 8000,
      system: `${system}\n\nAlways answer by calling the \`respond\` tool, never in plain text.`,
      tools: [{ name: "respond", description: "Give the answer.", input_schema: schema as Anthropic.Tool.InputSchema }],
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content: prompt }],
    });
    const call = msg.content.find((b) => b.type === "tool_use");
    if (call && call.type === "tool_use") return call.input;
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const json = text.match(/\{[\s\S]*\}/)?.[0];
    return json ? JSON.parse(json) : null;
  } catch (err) {
    console.warn("[build/assist] API call failed:", err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : (err as Error).message);
    return null;
  }
}

/** One structured call: the local Claude Code CLI, isolated like ai's backend, or the API when deployed. */
export function claude({ model, prompt, schema, system = SYSTEM }: { model: string; prompt: string; schema: Record<string, unknown>; system?: string }): Promise<unknown> {
  if (process.env.LLM_BACKEND === "api") return viaApi({ model, prompt, schema, system });
  const args = [
    "-p",
    "--output-format", "json",
    "--no-session-persistence",
    "--setting-sources", "",
    "--strict-mcp-config",
    "--tools", "",
    "--model", model,
    "--system-prompt", system,
    "--json-schema", JSON.stringify(schema),
  ];
  return new Promise((resolve) => {
    const child = spawn("claude", args, { cwd: os.tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), TIMEOUT_MS);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => {
      clearTimeout(timer);
      console.warn("[build/assist] claude not available:", String(err));
      resolve(null);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        console.warn(`[build/assist] claude -p exited ${code}: ${(stderr || stdout).slice(0, 300)}`);
        return resolve(null);
      }
      try {
        const res = JSON.parse(stdout) as { is_error?: boolean; result?: string; structured_output?: unknown };
        if (res.is_error) return resolve(null);
        if (res.structured_output) return resolve(res.structured_output);
        resolve(res.result ? JSON.parse(res.result) : null);
      } catch {
        resolve(null);
      }
    });
    child.stdin.end(prompt);
  });
}
