// Voice onboarding state: pure functions only (runs in the browser and on the server).
// The user's final transcript turns ARE the interview text: every saved answer is made of
// verbatim user turns, so every quote extracted later can be checked word for word.
import type { Audience, ProfileInput } from "../src/types";

export const VOICE_STATE_VERSION = 1;
export const STEPS = ["about", "people", "product", "build", "launch"] as const; // = platform/lib/pathway.ts ids
export type VoiceStep = (typeof STEPS)[number];
export const STEP_TITLES: Record<VoiceStep, string> = {
  about: "About you",
  people: "Your people",
  product: "Your first products",
  build: "Build it",
  launch: "Launch week",
};

/** Keys save_answer accepts. The first 10 are the spec's; network/past_sales/audience cover step 2. */
export const ANSWER_KEYS = [
  "life_story",
  "work",
  "skills",
  "what_people_ask_me",
  "challenges",
  "platforms",
  "credibility",
  "goal",
  "hours_per_week",
  "calls",
  "network",
  "past_sales",
  "audience",
] as const;
export type AnswerKey = (typeof ANSWER_KEYS)[number];

export type Turn = { i: number; role: "user" | "agent"; text: string; at: string; step: VoiceStep; mode: "voice" | "text" };
export type Card =
  | { type: "profile" }
  | { type: "progress" }
  | { type: "strength"; factor: string; mean: number; quote: string }
  | { type: "reach"; viewsPerPost: number; followers: number | null }
  | { type: "pick"; rank: 1 | 2 | 3 }
  | { type: "questionnaire"; link: string }
  | { type: "upload"; kind: UploadKind }
  | { type: "outline" }
  | { type: "launch" };
export type UploadKind = "resume" | "linkedin_pdf" | "insights_screenshots";

/** Compact top-3 summary kept in state (the full model output stays server-side). */
export type PickSummary = {
  rank: 1 | 2 | 3;
  name: string;
  type: string;
  price: number;
  targetSegment: string | null;
  timeToFirstDollarDays: number;
  pFirstSale: number;
  expectedRevenue30d: number;
  creatorHours: number;
  why: string[];
  note?: string;
};

export type VoiceOnboardingState = {
  version: typeof VOICE_STATE_VERSION;
  sessionId: string;
  creatorId: string;
  creatorName: string | null;
  step: VoiceStep;
  completed: VoiceStep[];
  mode: "voice" | "text";
  transcript: Turn[]; // final turns only
  answers: Partial<Record<AnswerKey, { turns: number[]; summary: string }>>; // turn indices into transcript
  lastSavedTurn: number; // user turns after this index are unassigned
  fields: Record<string, { value: unknown; source: string }>; // update_field
  documents: { kind: "resume" | "linkedin_pdf"; name: string; text: string }[];
  audience: Partial<Audience>;
  audienceSources: Record<string, string>;
  instagram: { handle: string; followers: number | null; posts: number } | null;
  profile: ProfileInput | null; // last built profile
  strengths: { factor: string; mean: number; quote: string } | null;
  picks: PickSummary[] | null;
  chosen: { rank: 1 | 2 | 3; name: string } | null;
  card: Card | null;
  updatedAt: string;
};

export function newVoiceState(sessionId: string, now: string, creatorName: string | null = null): VoiceOnboardingState {
  return {
    version: VOICE_STATE_VERSION,
    sessionId,
    creatorId: sessionId,
    creatorName,
    step: "about",
    completed: [],
    mode: "voice",
    transcript: [],
    answers: {},
    lastSavedTurn: -1,
    fields: {},
    documents: [],
    audience: {},
    audienceSources: {},
    instagram: null,
    profile: null,
    strengths: null,
    picks: null,
    chosen: null,
    card: null,
    updatedAt: now,
  };
}

// ---------- transcript ----------

export function addTurn(s: VoiceOnboardingState, role: Turn["role"], text: string, now: string): VoiceOnboardingState {
  const t = text.trim();
  if (!t) return s;
  const turn: Turn = { i: s.transcript.length, role, text: t, at: now, step: s.step, mode: s.mode };
  return { ...s, transcript: [...s.transcript, turn], updatedAt: now };
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9']{3,}/g) ?? []);

/**
 * save_answer: the answer is the user's own turns, matched to the agent's summary. The agent may
 * save late (after the next answer), so among the not-yet-assigned user turns we keep the ones
 * whose words overlap the summary; if none overlap, the oldest unassigned turn. If every turn is
 * assigned (they answered this in the same breath as another question), the best match overall.
 * The summary itself is never used as interview text.
 */
export function saveAnswer(s: VoiceOnboardingState, key: AnswerKey, summary: string, now: string): { state: VoiceOnboardingState; turns: number[] } {
  const user = s.transcript.filter((t) => t.role === "user");
  const assigned = new Set(Object.values(s.answers).flatMap((a) => a?.turns ?? []));
  const want = words(summary);
  const score = (text: string) => {
    const w = words(text);
    return w.size ? [...w].filter((x) => want.has(x)).length / Math.sqrt(w.size) : 0;
  };
  const unassigned = user.filter((t) => !assigned.has(t.i));
  let turns: number[] = [];
  if (unassigned.length) {
    const scored = unassigned.map((t) => ({ i: t.i, sc: score(t.text) }));
    const top = Math.max(...scored.map((x) => x.sc));
    turns = top > 0 ? scored.filter((x) => x.sc >= top * 0.5).map((x) => x.i) : [unassigned[0].i];
  } else if (user.length) {
    const best = [...user].sort((a, b) => score(b.text) - score(a.text))[0];
    if (score(best.text) > 0) turns = [best.i];
  }
  const prev = s.answers[key]?.turns ?? [];
  const merged = [...new Set([...prev, ...turns])].sort((a, b) => a - b);
  const last = turns.length ? Math.max(s.lastSavedTurn, ...turns) : s.lastSavedTurn;
  return {
    state: { ...s, answers: { ...s.answers, [key]: { turns: merged, summary } }, lastSavedTurn: last, updatedAt: now },
    turns,
  };
}

/** Verbatim interview text per key, built from the user's turns. */
export function interviewOf(s: VoiceOnboardingState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, a] of Object.entries(s.answers)) {
    const text = (a?.turns ?? []).map((i) => s.transcript[i]?.text).filter(Boolean).join(" ");
    if (text) out[k] = text;
  }
  return out;
}

export function updateField(s: VoiceOnboardingState, path: string, value: unknown, source: string, now: string): VoiceOnboardingState {
  return { ...s, fields: { ...s.fields, [path]: { value, source } }, updatedAt: now };
}

export function setStep(s: VoiceOnboardingState, step: VoiceStep, now: string): VoiceOnboardingState {
  const idx = STEPS.indexOf(step);
  const completed = [...new Set([...s.completed, ...STEPS.slice(0, idx)])];
  return { ...s, step, completed, updatedAt: now };
}

// ---------- progress ----------

type Need = { key: string; label: string; step: VoiceStep; weight: number; done: (s: VoiceOnboardingState) => boolean };

const answered = (k: AnswerKey) => (s: VoiceOnboardingState) => Boolean(s.answers[k]?.turns.length);
const field = (p: string) => (s: VoiceOnboardingState) => s.fields[p] !== undefined;
const hasAudienceNumbers = (s: VoiceOnboardingState) =>
  (s.audience.followers != null || field("audience.followers")(s)) &&
  (s.audience.avg_views_per_post != null || (s.audience.posts?.length ?? 0) >= 10 || field("audience.avg_views_per_post")(s));

export const NEEDS: Need[] = [
  { key: "life_story", label: "your story", step: "about", weight: 8, done: answered("life_story") },
  { key: "work", label: "your work", step: "about", weight: 8, done: answered("work") },
  { key: "skills", label: "your skills", step: "about", weight: 8, done: answered("skills") },
  { key: "what_people_ask_me", label: "what people ask you", step: "about", weight: 8, done: answered("what_people_ask_me") },
  { key: "credibility", label: "proof with numbers", step: "about", weight: 8, done: answered("credibility") },
  { key: "challenges", label: "your challenges", step: "about", weight: 4, done: answered("challenges") },
  { key: "goal", label: "your goal", step: "about", weight: 4, done: answered("goal") },
  { key: "hours_per_week", label: "hours per week", step: "about", weight: 10, done: (s) => answered("hours_per_week")(s) || field("constraints.hours_per_week")(s) },
  { key: "calls", label: "calls yes or no", step: "about", weight: 6, done: (s) => answered("calls")(s) || field("constraints.calls")(s) },
  { key: "audience", label: "followers and views", step: "people", weight: 14, done: hasAudienceNumbers },
  { key: "reachable_contacts", label: "people you can message", step: "people", weight: 8, done: field("warm_network.reachable_contacts") },
  { key: "known_personally_share", label: "share who know you personally", step: "people", weight: 6, done: field("warm_network.known_personally_share") },
  { key: "platforms", label: "where you post", step: "people", weight: 4, done: (s) => answered("platforms")(s) || Boolean(s.instagram) },
  { key: "picks", label: "your three picks", step: "product", weight: 4, done: (s) => Boolean(s.picks?.length) },
  { key: "chosen", label: "the product you choose", step: "product", weight: 2, done: (s) => Boolean(s.chosen) },
  { key: "build.key_ideas", label: "the key ideas", step: "build", weight: 2, done: field("build.key_ideas") },
  { key: "launch.start_day", label: "launch day", step: "launch", weight: 1, done: field("launch.start_day") },
];

export function progress(s: VoiceOnboardingState): { step: VoiceStep; stepNumber: number; percent: number; missing: string[]; missingThisStep: string[]; line: string } {
  const total = NEEDS.reduce((a, n) => a + n.weight, 0);
  const got = NEEDS.filter((n) => n.done(s)).reduce((a, n) => a + n.weight, 0);
  const percent = Math.round((got / total) * 100);
  const order = STEPS.indexOf(s.step);
  const missing = NEEDS.filter((n) => !n.done(s))
    .sort((a, b) => (a.step === s.step ? -1 : 0) - (b.step === s.step ? -1 : 0) || STEPS.indexOf(a.step) - STEPS.indexOf(b.step) || b.weight - a.weight)
    .filter((n) => STEPS.indexOf(n.step) <= Math.max(order, 1))
    .map((n) => n.key);
  const missingThisStep = NEEDS.filter((n) => n.step === s.step && !n.done(s)).map((n) => n.key);
  const stepNumber = order + 1;
  return { step: s.step, stepNumber, percent, missing, missingThisStep, line: `Step ${stepNumber} of 5 · ${percent}% complete` };
}

/** The silent context line sent to the agent after every tool result and step change. */
export function contextLine(s: VoiceOnboardingState): string {
  const p = progress(s);
  const need = p.missingThisStep.length ? p.missingThisStep.join(", ") : "nothing; this step is complete";
  return `[context, do not read aloud] Current step: ${s.step} (${p.line}). Still needed this step, in priority order: ${need}. ${s.creatorName ? `Creator name: ${s.creatorName}. ` : ""}Mode: ${s.mode}.`;
}

/** Greeting for a returning user. */
export function resumeLine(s: VoiceOnboardingState): string | null {
  if (!s.transcript.length) return null;
  const where: Record<VoiceStep, string> = {
    about: "getting to know you",
    people: "your audience",
    product: "your first products",
    build: "building your product",
    launch: "your launch week",
  };
  return `Welcome back${s.creatorName ? `, ${s.creatorName}` : ""}. We were on ${where[s.step]}. Want to pick up there?`;
}

/** What the agent says about the picks (numbers only from the model). */
export function spokenPicks(picks: PickSummary[], theses: Record<string, string | undefined>, note?: string): string {
  const ordinal = ["One", "Two", "Three"];
  const lines = picks.map((p) => {
    const days = Math.max(1, Math.round(p.timeToFirstDollarDays));
    const why = theses[p.name] ?? p.why[0];
    return `${ordinal[p.rank - 1]}: ${p.name}. About ${days} days to a first dollar, ${Math.round(p.pFirstSale * 100)} percent chance of a sale in 30 days.${p.note ? ` Note: ${p.note}.` : ""} Why: ${why}`;
  });
  return `Reveal these one at a time, fastest first. ${lines.join(" ")}${note ? ` Also: ${note}` : ""}`;
}

/**
 * What's been covered so far, passed to each new session as the {{session_context}} dynamic
 * variable, so switching voice <-> text (or coming back later) never repeats a question.
 * Uses the agent's own short summaries and the fields it set; capped to stay small.
 */
export function sessionContext(s: VoiceOnboardingState): string {
  const lines: string[] = [];
  for (const [k, a] of Object.entries(s.answers)) if (a?.summary) lines.push(`- ${k}: ${a.summary}`);
  for (const [path, f] of Object.entries(s.fields)) lines.push(`- ${path} = ${JSON.stringify(f.value)}`);
  if (!lines.length) return "Nothing yet. This is a new conversation.";
  const p = progress(s);
  const text = `${s.creatorName ? `Creator name: ${s.creatorName}. ` : ""}Current step: ${s.step} (${p.line}). Already answered, don't ask again:\n${lines.join("\n")}\nStill needed this step: ${p.missingThisStep.join(", ") || "nothing"}.`;
  return text.slice(0, 3000);
}
