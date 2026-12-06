/**
 * The one function that builds the model input (server only: ai's extraction runs the LLM).
 *
 * 1. ai's buildProfile turns the interview answers (+ résumé text) into experience, skills, story,
 *    the 8 factors with verbatim quotes, and sources.
 * 2. lib/model/input.ts (buildModelInput) merges what the platform collected on top: pulled
 *    accounts → audience, the form → warm_network and idea fit, typed ideas → candidates.
 *
 * Platform-collected data wins for audience, warm network, constraints and products; ai's
 * interview, quotes, factors and sources survive. A profile that already has factors (the
 * Marcus demo) skips extraction, so the demo runs with no LLM calls.
 */
import { createHash } from "node:crypto";
import { buildProfile, type InterviewState } from "@firstdollar/ai";
import type { ModelProfile } from "@/lib/profile/types";
import { buildModelInput } from "./input";
import { factsText } from "@/lib/profile/facts";

export type BuiltInput = {
  profile: Record<string, unknown>;
  missing: string[];
  extracted: boolean;
  /** Set when the extraction ran now (not reused): the client keeps it as `ai_extract`. */
  extract?: { key: string; value: Record<string, unknown> };
};

export async function buildForModel(p: ModelProfile): Promise<BuiltInput> {
  const base = buildModelInput(p);
  const missing = base.missing.filter((m) => !/product idea/i.test(m)); // ai generates ideas when there are none
  const interview = Object.fromEntries(
    Object.entries(p.interview ?? {}).filter(([, v]) => typeof v === "string" && v.trim()),
  ) as Record<string, string>;
  // Facts the creator edited on the Profile page: sent as a document, and they win over the chat.
  const facts = p.facts?.length ? factsText(p.facts) : "";
  if ((!Object.keys(interview).length && !facts) || p.factors) return { profile: base.profile, missing, extracted: false };

  const state: InterviewState = {
    sessionId: "platform",
    turns: [],
    answers: interview,
    current: null,
    followedUp: [],
    documents: [
      ...(facts ? [{ name: "Facts the creator checked and corrected (these override the interview where they differ)", text: facts }] : []),
      ...(p.resume?.text ? [{ name: p.resume.file_name, text: p.resume.text }] : []),
    ],
    audienceKnown: true,
    done: true,
  };
  const b = base.profile as Record<string, any>;
  const creator = { name: p.creator?.name ?? undefined, handle: p.creator?.handle ?? undefined };
  // The LLM's reading of the same answers varies run to run; reuse it while its inputs are unchanged,
  // so a rerun on new form answers moves only because of those answers.
  const key = createHash("sha256").update(JSON.stringify({ interview, documents: state.documents, audience: b.audience ?? null, creator })).digest("hex").slice(0, 32);
  const reused = p.ai_extract?.key === key ? p.ai_extract.value : null;
  const ai = (reused ?? (await buildProfile(state, { audience: b.audience, creator }))) as Record<string, any>;

  const segments = b.audience?.segments?.length ? b.audience.segments : ai.audience?.segments;
  const profile: Record<string, unknown> = {
    ...ai,
    ...b,
    interview: ai.interview,
    experience: b.experience?.length ? b.experience : ai.experience,
    skills: ai.skills,
    story: ai.story,
    interests: ai.interests,
    factors: ai.factors,
    audience: { ...ai.audience, ...b.audience, ...(segments?.length ? { segments } : {}) },
    constraints: { ...ai.constraints, ...(b.constraints ?? {}) },
    warm_network: b.warm_network ?? ai.warm_network ?? null,
    past_sales: b.past_sales ?? ai.past_sales ?? null,
    sources: { ...(ai.sources ?? {}), ...(b.sources ?? {}) },
  };
  return { profile, missing, extracted: true, ...(reused ? {} : { extract: { key, value: ai } }) };
}
