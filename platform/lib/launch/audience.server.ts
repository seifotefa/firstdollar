/** Drafts the audience brief for step 5 (see lib/launch/audience.ts). Same LLM bridge as the launch writer. */

import { claude, MODEL_FAST } from "@/lib/build/assist.server";
import type { AudienceDraft, AudienceDraftRequest } from "./audience";

const SYSTEM = `You help a first-time creator understand the exact people their first digital product is for, so their launch posts speak to them.

Rules:
- Base everything on the creator's material and the product. Where you infer, keep it ordinary and likely, never oddly specific. No made-up statistics, names or quotes.
- "where": real, specific places these people spend time online (platforms, kinds of communities, subreddits, Discord servers, LinkedIn groups). 3 to 5 items, short.
- "pains": what they're stuck on right now, in plain words they'd use. 3 to 5 items, each under 12 words.
- "words": phrases they'd actually say or search, good as a post's first line. 3 to 5 items, each under 10 words, no quotes marks.
- "objections": what would stop them paying for this. 3 items, each under 12 words.
- "who": one or two sentences, concrete (stage of life, situation, goal).
- Plain text, no em dashes, no hashtags, no hype.`;

const SCHEMA = {
  type: "object",
  properties: {
    who: { type: "string" },
    where: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
    pains: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
    words: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
    objections: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 3 },
  },
  required: ["who", "where", "pains", "words", "objections"],
  additionalProperties: false,
};

export async function draftAudience(r: AudienceDraftRequest): Promise<AudienceDraft | null> {
  const c = r.creator;
  const interview = Object.entries(c.interview ?? {}).map(([k, v]) => `- ${k}: ${v}`).join("\n");
  const prompt = [
    `PRODUCT: "${r.product.name}"${r.product.type ? ` (${r.product.type})` : ""}${r.product.price ? `, $${r.product.price}` : ""}`,
    r.product.target_segment ? `THE MODEL'S TARGET SEGMENT: ${r.product.target_segment}` : "",
    r.product.thesis ? `WHY IT FITS: ${r.product.thesis}` : "",
    r.reach_target ? `WHO THE CREATOR SAID THEY WANT TO REACH: ${r.reach_target}` : "",
    `CREATOR: ${[c.name, c.occupation].filter(Boolean).join(", ")}`,
    interview ? `IN THEIR OWN WORDS:\n${interview}` : "",
    c.vouches?.length ? `WHAT PEOPLE WHO KNOW THEM SAID:\n${c.vouches.map((v) => `- "${v}"`).join("\n")}` : "",
    "Describe the people this product is for.",
  ]
    .filter(Boolean)
    .join("\n\n");
  const out = (await claude({ model: MODEL_FAST, system: SYSTEM, prompt, schema: SCHEMA })) as AudienceDraft | null;
  if (!out?.who) return null;
  const clean = (s: string) => s.replace(/—/g, ", ").replace(/^["']|["']$/g, "").trim();
  return {
    who: clean(out.who),
    where: out.where.map(clean).filter(Boolean),
    pains: out.pains.map(clean).filter(Boolean),
    words: out.words.map(clean).filter(Boolean),
    objections: out.objections.map(clean).filter(Boolean),
  };
}
