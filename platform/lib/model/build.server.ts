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
import { buildProfile, type InterviewState } from "@firstdollar/ai";
import type { ModelProfile } from "@/lib/profile/types";
import { buildModelInput } from "./input";
import { factsText } from "@/lib/profile/facts";

export type BuiltInput = { profile: Record<string, unknown>; missing: string[]; extracted: boolean };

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
  const ai = (await buildProfile(state, {
    audience: b.audience,
    creator: { name: p.creator?.name ?? undefined, handle: p.creator?.handle ?? undefined },
  })) as Record<string, any>;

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
  return { profile, missing, extracted: true };
}
