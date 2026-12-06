/**
 * Writes launch-week messages and posts (step 5).
 * Same TEMPORARY BRIDGE as the editor assist (lib/build/assist.server.ts):
 * this belongs to ai-agent's launch copy and moves there once it ships.
 */

import type { AssistCreator } from "@/lib/build/assist";
import { claude, MODEL, MODEL_FAST } from "@/lib/build/assist.server";

export type LaunchWriteRequest = {
  mode: "all" | "one";
  product: { name: string; price: number | null; format?: string };
  creator: AssistCreator;
  /** What the product actually contains: headings and a little of the text. */
  product_summary?: string;
  tasks: { id: string; day: number; kind: string; title: string; who?: string; copy: string }[];
  /** Who the product is for, confirmed by the creator (components/launch/AudienceBrief). Posts are written to it. */
  audience?: { who: string; where: string[]; pains: string[]; words: string[]; objections: string[] };
  /** For mode "one": which task to rewrite. */
  task_id?: string;
  instruction?: string;
};

export type LaunchWriteResponse = { kind: "all"; copies: { id: string; copy: string }[] } | { kind: "one"; versions: string[] };

const SYSTEM = `You write launch-week messages and posts for a creator selling their first digital product to people who mostly already know them.

Hard rules:
- Sound like a real person texting friends, not a marketer. Plain words, short lines. No hype, no "game-changer", "unlock", "level up", "don't miss out", no hashtags, at most one emoji and usually none. No em dashes.
- Use only facts from the creator's material and the product summary. Never invent results, numbers, testimonials or buyers. If a message needs a fact you don't have, put a gap like [ADD: what the first buyer said].
- There is no store or checkout link. Never add a link or "link in bio". Keep the draft's way to get it: reply to the message, or DM a keyword. In direct messages, start with [name] so the creator personalises each one.
- Intro requests go to a friend who said they know people the creator wants to reach. Thank them, name the people they mentioned, and include a short message in quotes they can forward as is, written as the friend talking about the creator ("My friend X just made..."). Keep the friend's names exactly as given.
- Direct messages: under 60 words, one ask, easy to say no to.
- Posts (kind "post") are for the AUDIENCE below when it's given: open with one of their pains or the words they use, speak to where they are, and answer one objection when it fits. Write each post as three versions in exactly this layout, nothing before or after:
Instagram caption:
<under 90 words, a first line that makes someone stop>

Reel / TikTok script:
Hook (0-3s): <what you say on screen>
Middle: <2-4 short beats>
End: <the call to action>

X post:
<under 280 characters>
- Stories (kind "story"): one or two short lines (under 30 words) for the AUDIENCE, then a last line "Sticker: ..." with one interactive sticker that fits (poll with two options, question, emoji slider or countdown).
- Plain text only. Line breaks are fine. No markdown.`;

function ctx(r: LaunchWriteRequest): string {
  const c = r.creator;
  const interview = Object.entries(c.interview ?? {}).map(([k, v]) => `- ${k}: ${v}`).join("\n");
  return [
    `PRODUCT: "${r.product.name}"${r.product.price ? `, $${r.product.price}` : ""}${r.product.format ? ` (${r.product.format})` : ""}`,
    r.product_summary ? `WHAT'S INSIDE:\n${r.product_summary.slice(0, 4000)}` : "",
    `CREATOR: ${[c.name, c.occupation].filter(Boolean).join(", ")}`,
    interview ? `IN THEIR OWN WORDS:\n${interview}` : "",
    c.vouches?.length ? `WHAT PEOPLE WHO KNOW THEM SAID:\n${c.vouches.map((v) => `- "${v}"`).join("\n")}` : "",
    r.audience
      ? `AUDIENCE (confirmed by the creator):\nWho: ${r.audience.who}\nWhere they are: ${r.audience.where.join("; ")}\nStuck on: ${r.audience.pains.join("; ")}\nWhat they say: ${r.audience.words.join("; ")}\nWhat would stop them buying: ${r.audience.objections.join("; ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const describe = (t: LaunchWriteRequest["tasks"][number]) => `[${t.id}] Day ${t.day}, ${t.kind}: ${t.title}${t.who ? ` (to: ${t.who})` : ""}\nCurrent draft:\n${t.copy}`;

export async function writeLaunch(r: LaunchWriteRequest): Promise<LaunchWriteResponse | null> {
  const tasks = r.tasks.filter((t) => t.kind !== "prep");
  if (r.mode === "all") {
    const out = (await claude({
      model: MODEL,
      system: SYSTEM,
      prompt: `${ctx(r)}\n\nRewrite every message and post below for this creator and product. Keep each one's job (its day and who it's for). Fill gaps from the material above where you can; leave [ADD: ...] where you can't.\n\n${tasks.map(describe).join("\n\n")}`,
      schema: {
        type: "object",
        properties: {
          copies: {
            type: "array",
            items: { type: "object", properties: { id: { type: "string" }, copy: { type: "string" } }, required: ["id", "copy"], additionalProperties: false },
          },
        },
        required: ["copies"],
        additionalProperties: false,
      },
    })) as { copies?: { id: string; copy: string }[] } | null;
    const ids = new Set(tasks.map((t) => t.id));
    const copies = (out?.copies ?? []).filter((c) => ids.has(c.id) && c.copy?.trim()).map((c) => ({ id: c.id, copy: c.copy.replace(/—/g, ", ").trim() }));
    return copies.length ? { kind: "all", copies } : null;
  }

  const task = tasks.find((t) => t.id === r.task_id);
  if (!task) return null;
  const out = (await claude({
    model: MODEL_FAST,
    system: SYSTEM,
    prompt: `${ctx(r)}\n\nWrite 2 clearly different versions of this ${task.kind === "dm" || task.kind === "followup" ? "message" : "post"} (for example one warmer and shorter, one more specific).${r.instruction ? ` The creator asks: ${r.instruction}` : ""}\n\n${describe(task)}`,
    schema: {
      type: "object",
      properties: { versions: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 } },
      required: ["versions"],
      additionalProperties: false,
    },
  })) as { versions?: string[] } | null;
  const versions = (out?.versions ?? []).map((v) => v.replace(/—/g, ", ").trim()).filter(Boolean);
  return versions.length ? { kind: "one", versions } : null;
}
