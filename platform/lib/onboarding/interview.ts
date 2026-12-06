import type { InterviewKey, ModelProfile } from "@/lib/profile/types";

/**
 * Step 1 interview. Each question writes one part of the model profile
 * (model/schema.md: `interview`, `constraints`).
 *
 * Scripted for the MVP. The ai-agent's onboarding conversation replaces the
 * wording and follow-ups later; the fields each answer fills stay the same.
 */

export type Choice = { label: string; value: string };

export type Question = {
  id: InterviewKey | "hours" | "calls";
  ask: string;
  /** Short reaction that opens the next message. */
  ack?: string;
  choices?: Choice[];
  placeholder?: string;
  /** Label used in the summary card. */
  label: string;
  apply: (answer: string, profile: ModelProfile) => Partial<ModelProfile>;
  /** How the answer reads in the summary. */
  show?: (answer: string) => string;
};

const text =
  (key: InterviewKey) =>
  (answer: string, profile: ModelProfile): Partial<ModelProfile> => ({
    interview: { ...profile.interview, [key]: answer.trim() },
  });

export const INTRO =
  "Hi. I'll help you find the first thing you should sell, and a clear path to your first dollar. It takes about five minutes.";

export const QUESTIONS: Question[] = [
  {
    id: "work",
    label: "Work",
    ask: "First, **what do you do for work right now?** You can also attach your résumé with the paperclip.",
    placeholder: "For example: product designer at a fintech, 4 years",
    apply: (answer, profile) => ({
      ...text("work")(answer, profile),
      creator: { ...profile.creator, occupation: profile.creator?.occupation ?? answer.trim() },
    }),
  },
  {
    id: "what_people_ask_me",
    label: "People ask you about",
    ack: "Got it.",
    ask: "**What do people always come to you for help with?** Friends, coworkers, DMs, whatever keeps coming up.",
    placeholder: "The questions you keep answering",
    apply: text("what_people_ask_me"),
  },
  {
    id: "credibility",
    label: "Proof",
    ack: "That's usually where the first product is.",
    ask: '**What could you point to as proof?** Results, wins, years in. Anything you\'d show someone who asked "why you?"',
    placeholder: "Results, wins, numbers",
    apply: text("credibility"),
  },
  {
    id: "life_story",
    label: "Your story",
    ack: "Good. That's what makes a stranger trust you.",
    ask: "**Give me the short version of your story.** How did you get here?",
    apply: text("life_story"),
  },
  {
    id: "skills",
    label: "What you're good at",
    ask: "**What can you do that most people find hard?**",
    apply: text("skills"),
  },
  {
    id: "platforms",
    label: "Where you post",
    ask: '**Where do you post, and what are your handles?** Paste your Instagram, TikTok, X, LinkedIn or GitHub links (or @handles) and I\'ll pull your public numbers. "Nowhere yet" is a fine answer.',
    placeholder: "For example: instagram @yourhandle, github.com/you",
    apply: text("platforms"),
  },
  {
    id: "challenges",
    label: "What's in the way",
    ask: "**What makes building something on the side hard right now?**",
    apply: text("challenges"),
  },
  {
    id: "hours",
    label: "Time",
    ack: "Noted. We'll plan around that.",
    ask: "**How many hours a week can you honestly give this?**",
    choices: [
      { label: "2 hrs", value: "2" },
      { label: "4 hrs", value: "4" },
      { label: "6 hrs", value: "6" },
      { label: "10+ hrs", value: "10" },
    ],
    apply: (answer, profile) => ({
      constraints: {
        calls: profile.constraints?.calls ?? true,
        income_target: profile.constraints?.income_target ?? null,
        hours_per_week: Number(answer),
      },
    }),
    show: (answer) => `${answer === "10" ? "10+" : answer} hours a week`,
  },
  {
    id: "calls",
    label: "Calls",
    ask: "**Are you open to 1:1 calls,** or should everything run without you?",
    choices: [
      { label: "Open to calls", value: "yes" },
      { label: "No calls", value: "no" },
    ],
    apply: (answer, profile) => ({
      constraints: {
        hours_per_week: profile.constraints?.hours_per_week ?? 4,
        income_target: profile.constraints?.income_target ?? null,
        calls: answer === "yes",
      },
    }),
    show: (answer) => (answer === "yes" ? "Open to 1:1 calls" : "No calls, everything runs without you"),
  },
  {
    id: "goal",
    label: "Goal",
    ask: "Last one: **what would making money from this change for you?**",
    apply: text("goal"),
  },
];

export const OUTRO =
  "That's everything I need for now. Here's what I heard. Check it's right, then we'll look at who already knows you.";

/** Answers the demo persona gives, taken from their profile. */
export function demoAnswers(profile: ModelProfile): string[] {
  return QUESTIONS.map((q) => {
    if (q.id === "hours") return String(profile.constraints?.hours_per_week ?? 4);
    if (q.id === "calls") return profile.constraints?.calls ? "yes" : "no";
    return profile.interview?.[q.id] ?? "";
  });
}

export function choiceLabel(q: Question, value: string) {
  return q.choices?.find((c) => c.value === value)?.label ?? value;
}
