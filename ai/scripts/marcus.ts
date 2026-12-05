// Demo inputs built from the model's own example persona (GET /example on the model API), so no
// persona data is copied into this branch. Marcus Reid is fictional (labelled in the model branch).
import { MODEL_API_URL } from "../src/model";
import type { StepKey } from "../src/interview";
import type { Audience, Profile } from "../src/types";

export async function fetchExample(): Promise<Profile> {
  const res = await fetch(`${MODEL_API_URL}/example`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`GET /example failed: ${res.status}`);
  return (await res.json()) as Profile;
}

/** Canned interview answers: the example's interview, plus the extra steps the example encodes as numbers. */
export function cannedAnswers(example: Profile): Record<StepKey, string> {
  const i = example.interview ?? {};
  return {
    life_story: i.life_story ?? "",
    work: i.work ?? "",
    skills: i.skills ?? "",
    credibility: i.credibility ?? "",
    what_people_ask_me: i.what_people_ask_me ?? "",
    challenges: i.challenges ?? "",
    platforms: `${i.platforms ?? ""} About 14,200 followers.`,
    audience: "A typical post gets around 9,000 views.",
    time: "4 hours a week, early mornings. No calls, I don't have the hours.",
    network: "About 60 people I could message directly, colleagues and gym friends. Maybe 18% of my followers know me personally.",
    past_sales: "No, I've never sold anything.",
    goal: i.goal ?? "",
  };
}

/** The audience block as platform-agent would deliver it (followers, posts, countries...). */
export function platformAudience(example: Profile): Partial<Audience> {
  const { segments: _s, ...rest } = example.audience;
  return rest;
}

/** Same, but as if the Instagram pull failed: only what the creator types in the chat. */
export const MANUAL_AUDIENCE: Partial<Audience> = {};
