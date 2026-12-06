/**
 * Client side. Makes the creator's "ask your people" form (POST /api/forms)
 * and returns the `ask` block to keep on the profile. Used by step 2 and by
 * the live crowd page (/crowd), which marks its form as a demo.
 */

import type { ModelProfile } from "@/lib/profile/types";
import { crowdQuestions, generateQuestions, pitchFrom } from "./questions";

export async function createAsk(profile: ModelProfile, opts: { demo?: boolean } = {}): Promise<NonNullable<ModelProfile["ask"]>> {
  // The live crowd form is for strangers: four taps, no "how do you know them".
  const questions = opts.demo ? crowdQuestions(profile) : generateQuestions(profile);
  const res = await fetch("/api/forms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      creator_name: profile.creator?.name ?? "",
      questions,
      reach_target: profile.reach_target ?? null,
      pitch: pitchFrom(profile),
      ...(opts.demo ? { demo: true } : {}),
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't make the form.");
  return {
    form_id: body.id,
    secret: body.secret,
    share_path: body.share_path,
    created_at: new Date().toISOString(),
    reachable_contacts: profile.ask?.reachable_contacts ?? null,
    responses: [],
    opens: 0,
    has_intro: questions.some((q) => q.kind === "intro"),
    ...(opts.demo ? { demo: true } : {}),
  };
}
