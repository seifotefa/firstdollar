/**
 * Facts about the creator: short, editable lines grouped by topic. They start
 * as the step 1 answers split into sentences, plus any experience on the
 * profile. Once the creator edits, adds or deletes one, the list is saved on
 * the profile (`facts`) and their version sticks, even if the interview changes.
 *
 * The model input carries them to ai's extraction as a document, so a
 * correction here wins over what the chat inferred (lib/model/build.server.ts).
 */

import type { InterviewKey, ModelProfile } from "./types";

export const FACT_SECTIONS = [
  { id: "who", title: "Who you are", from: ["life_story", "challenges"] },
  { id: "work", title: "Work and proof", from: ["work", "credibility"] },
  { id: "asks", title: "What people come to you for", from: ["what_people_ask_me", "skills"] },
  { id: "aims", title: "Where you post and what you want", from: ["platforms", "goal"] },
] as const satisfies readonly { id: string; title: string; from: readonly InterviewKey[] }[];

export type FactSection = (typeof FACT_SECTIONS)[number]["id"];
export type Fact = { id: string; section: FactSection; text: string };

export const FACT_MAX = 300;

const newId = () => Math.random().toString(36).slice(2, 10);

/** "I'm a banker. I train at 5am!" → ["I'm a banker.", "I train at 5am!"] */
function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)
    .map((s) => s.trim())
    .filter((s) => s.replace(/[^\p{L}\p{N}]/gu, "").length >= 4);
}

/** The facts as the onboarding left them, before any edits. */
export function deriveFacts(p: ModelProfile): Fact[] {
  const out: Fact[] = [];
  for (const sec of FACT_SECTIONS) {
    for (const key of sec.from) {
      const answer = p.interview?.[key];
      // Ids are stable, so the first edit (which saves the list) doesn't remount the field being typed in.
      if (typeof answer === "string") sentences(answer).forEach((s, i) => out.push({ id: `${key}-${i}`, section: sec.id, text: s.slice(0, FACT_MAX) }));
    }
    if (sec.id === "work") {
      for (const [i, e] of (p.experience ?? []).entries()) {
        const years = e.end_year ? `${e.start_year} to ${e.end_year}` : `since ${e.start_year}`;
        const line = `${e.title}${e.topic ? ` (${e.topic})` : ""}, ${years}.`;
        if (!out.some((f) => f.text.toLowerCase().includes(e.title.toLowerCase()))) out.push({ id: `experience-${i}`, section: "work", text: line });
      }
    }
  }
  return out;
}

/** The creator's own list once they've touched it, else the derived one. */
export function factsOf(p: ModelProfile): Fact[] {
  return (p.facts as Fact[] | undefined) ?? deriveFacts(p);
}

/** Plain text for the model's extraction: one section per heading, one fact per line. */
export function factsText(facts: Fact[]): string {
  return FACT_SECTIONS.map((sec) => {
    const lines = facts.filter((f) => f.section === sec.id && f.text.trim()).map((f) => `- ${f.text.trim()}`);
    return lines.length ? `${sec.title}:\n${lines.join("\n")}` : "";
  })
    .filter(Boolean)
    .join("\n\n");
}

export { newId as factId };
