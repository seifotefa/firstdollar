/**
 * The questions on a creator's "ask your people" form. All taps, no typing:
 * every question is multiple choice, and they are generated per creator from
 * their profile (skills, experience, product ideas, accounts) when the form is
 * made. Safe to import from client and server.
 *
 * Deterministic templates for now. ai-agent's adaptive questionnaire
 * (ai/src/ask) can generate the same Question shape later.
 */

import type { ModelProfile } from "@/lib/profile/types";

export const KINDS = [
  "tie", // how they know the creator → close / acquaintance counts
  "years", // how long
  "topics", // what people come to the creator for (multi)
  "product", // would you pay for this one product → its fit
  "format", // formats they'd actually use (multi)
  "price", // fair price
  "soon", // how soon they'd want it
  "share", // how many people they'd forward it to
  "where", // where they see the creator (multi)
  "traits", // what the creator is like (multi)
  "review", // would they review it if given it free
] as const;
export type QuestionKind = (typeof KINDS)[number];

export type Option = { id: string; label: string; hint?: string; value?: number };

export type Question = {
  id: string;
  kind: QuestionKind;
  title: string;
  hint?: string;
  multi?: boolean;
  /** Product questions: the candidate's name, so the answer maps to it. */
  product?: string;
  options: Option[];
};

export const TIE_OPTIONS: Option[] = [
  { id: "close", label: "Close friend or family", hint: "We talk all the time" },
  { id: "friend", label: "Friend or coworker", hint: "We know each other well" },
  { id: "acquaintance", label: "We've met", hint: "Through work, school or friends" },
  { id: "follower", label: "I follow them online", hint: "We haven't met" },
];

const TYPE_NOUN: Record<string, string> = {
  download: "guide",
  course: "course",
  meeting: "1:1 call",
  webinar: "live session",
  community: "group",
  membership: "membership",
};
const TYPE_LABEL: Record<string, string> = {
  download: "A guide or template",
  course: "A video course",
  meeting: "A 1:1 call",
  webinar: "A live session",
  community: "A small group or community",
  membership: "A monthly membership",
};
const PLATFORM_LABEL: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
  linkedin: "LinkedIn",
  github: "GitHub",
  youtube: "YouTube",
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** "I can program training that fits 4 hours a week" → "Program training that fits 4 hours a week". */
function skillToTopic(sentence: string): string | null {
  const s = sentence
    .trim()
    .replace(/^(and|also)\s+/i, "")
    .replace(/^i\s+(can|know how to|know|am good at|'m good at|help people|teach)\s+/i, "")
    .replace(/^i\s+/i, "")
    .replace(/[.!]+$/, "")
    .trim();
  if (s.length < 4 || s.split(/\s+/).length > 12) return null;
  return cap(s);
}

/** Up to six things people might come to the creator for. */
export function topicsFor(p: ModelProfile): string[] {
  const out: string[] = [];
  const add = (t: string | null | undefined) => {
    if (!t) return;
    const label = clip(cap(t.trim()), 60);
    if (label.length < 3) return;
    if (out.some((o) => o.toLowerCase() === label.toLowerCase())) return;
    out.push(label);
  };
  for (const sentence of (p.interview?.skills ?? "").split(/(?<=[.!?;])\s+|\n+/)) add(skillToTopic(sentence));
  for (const e of p.experience ?? []) add(e.topic);
  for (const s of p.audience?.segments ?? []) if (!/^other$/i.test(s.name)) add(s.name);
  return out.slice(0, 6);
}

type Idea = { name: string; type: string; price?: number | null; target_segment?: string };

function ideasFor(p: ModelProfile): Idea[] {
  const list: Idea[] = p.candidate_products?.length
    ? p.candidate_products.map((c) => ({ name: c.name, type: c.type, price: c.price, target_segment: c.target_segment }))
    : ((p.product_ideas ?? []) as Idea[]);
  return list.filter((i) => i.name?.trim()).slice(0, 5);
}

/** The full question set for one creator. */
export function generateQuestions(p: ModelProfile): Question[] {
  const name = p.creator?.name?.trim().split(/\s+/)[0] || "them";
  const qs: Question[] = [];

  qs.push({ id: "tie", kind: "tie", title: `How do you know ${name}?`, options: TIE_OPTIONS });

  qs.push({
    id: "years",
    kind: "years",
    title: `How long have you known ${name}?`,
    options: [
      { id: "lt1", label: "Under a year" },
      { id: "1to3", label: "1 to 3 years" },
      { id: "3to10", label: "3 to 10 years" },
      { id: "10plus", label: "More than 10 years" },
    ],
  });

  const topics = topicsFor(p);
  qs.push({
    id: "topics",
    kind: "topics",
    multi: true,
    title: `What would you ask ${name} for help with?`,
    hint: "Pick any that fit.",
    options: [
      ...(topics.length
        ? topics.map((t, i) => ({ id: `t${i}`, label: t }))
        : [
            { id: "t0", label: "Their job or career" },
            { id: "t1", label: "A hobby they're into" },
            { id: "t2", label: "Health or fitness" },
            { id: "t3", label: "Money or business" },
          ]),
      { id: "none", label: "Not sure yet" },
    ],
  });

  const ideas = ideasFor(p);
  ideas.forEach((idea, i) => {
    const noun = TYPE_NOUN[idea.type] ?? "product";
    const price = idea.price && idea.price > 0 ? `$${Math.round(idea.price)}` : null;
    qs.push({
      id: `p${i}`,
      kind: "product",
      product: idea.name,
      title: price ? `Would you pay ${price} for “${clip(idea.name, 70)}”?` : `Would you buy “${clip(idea.name, 70)}”?`,
      hint: `A ${noun} from ${name}${idea.target_segment && idea.target_segment !== "all segments" ? `, for ${idea.target_segment.toLowerCase()}` : ""}.`,
      options: [
        { id: "yes", label: "Yes, I'd buy it" },
        { id: "maybe", label: "Maybe, depends what's in it" },
        { id: "free", label: "Only if it were free" },
        { id: "no", label: "Not for me" },
      ],
    });
  });
  if (!ideas.length) {
    qs.push({
      id: "p0",
      kind: "product",
      title: `If ${name} made a short guide on what they know, would you buy it?`,
      options: [
        { id: "yes", label: "Yes" },
        { id: "maybe", label: "Maybe" },
        { id: "free", label: "Only if it were free" },
        { id: "no", label: "Not for me" },
      ],
    });
  }

  qs.push({
    id: "format",
    kind: "format",
    multi: true,
    title: "Which of these would you actually use?",
    hint: "Pick any.",
    options: [
      ...Object.entries(TYPE_LABEL)
        .filter(([t]) => t !== "meeting" || p.constraints?.calls !== false)
        .map(([id, label]) => ({ id, label })),
    ],
  });

  qs.push({
    id: "price",
    kind: "price",
    title: `What feels fair for something from ${name} that solved this for you?`,
    options: [
      { id: "0", label: "Free", value: 0 },
      { id: "10", label: "$10", value: 10 },
      { id: "25", label: "$25", value: 25 },
      { id: "50", label: "$50", value: 50 },
      { id: "100", label: "$100", value: 100 },
      { id: "200", label: "$200+", value: 200 },
    ],
  });

  qs.push({
    id: "soon",
    kind: "soon",
    title: "If it existed today, when would you get it?",
    options: [
      { id: "now", label: "Right away" },
      { id: "month", label: "Sometime this month" },
      { id: "later", label: "Someday" },
      { id: "never", label: "Probably never" },
    ],
  });

  qs.push({
    id: "share",
    kind: "share",
    title: "How many people do you know who'd want it too?",
    options: [
      { id: "0", label: "None", value: 0 },
      { id: "1", label: "1 or 2", value: 2 },
      { id: "3", label: "3 to 5", value: 4 },
      { id: "6", label: "6 or more", value: 6 },
    ],
  });

  const platforms = [...new Set([...(p.socials ?? []).map((s) => s.platform), p.audience?.platform].filter(Boolean) as string[])];
  qs.push({
    id: "where",
    kind: "where",
    multi: true,
    title: `Where would you hear from ${name}?`,
    hint: "Pick any.",
    options: [
      ...platforms.slice(0, 4).map((pl) => ({ id: pl, label: PLATFORM_LABEL[pl] ?? cap(pl) })),
      { id: "texts", label: "Texts or group chats" },
      { id: "inperson", label: "In person" },
      { id: "email", label: "Email" },
    ],
  });

  qs.push({
    id: "traits",
    kind: "traits",
    multi: true,
    title: `Which sound like ${name}?`,
    hint: "Pick up to three.",
    options: [
      { id: "expert", label: "Really knows their stuff" },
      { id: "results", label: "Gets real results" },
      { id: "clear", label: "Explains things simply" },
      { id: "disciplined", label: "Disciplined" },
      { id: "honest", label: "Honest, no hype" },
      { id: "helpful", label: "Always helps people out" },
    ],
  });

  qs.push({
    id: "review",
    kind: "review",
    title: `If ${name} gave it to you free, would you write an honest review?`,
    options: [
      { id: "yes", label: "Yes, happy to" },
      { id: "maybe", label: "Maybe" },
      { id: "no", label: "No thanks" },
    ],
  });

  return qs;
}

/** The set used for forms made before questions were generated. */
export function defaultQuestions(creatorFirstName: string): Question[] {
  return generateQuestions({ creator: { name: creatorFirstName } });
}

// ---------- server-side check of a question set sent by the creator ----------

const ID = /^[a-z0-9_]{1,24}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Cleans a question set from the client. Returns null when it isn't usable. */
export function sanitizeQuestions(raw: unknown): Question[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Question[] = [];
  const seen = new Set<string>();
  for (const q of raw.slice(0, 20)) {
    if (!q || typeof q !== "object") continue;
    const r = q as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null;
    const kind = KINDS.includes(r.kind as QuestionKind) ? (r.kind as QuestionKind) : null;
    const title = str(r.title, 160);
    if (!id || !kind || !title || seen.has(id) || !Array.isArray(r.options)) continue;
    const options: Option[] = [];
    const optIds = new Set<string>();
    for (const o of r.options.slice(0, 10)) {
      const ro = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
      const oid = typeof ro.id === "string" && ID.test(ro.id) ? ro.id : null;
      const label = str(ro.label, 100);
      if (!oid || !label || optIds.has(oid)) continue;
      optIds.add(oid);
      options.push({
        id: oid,
        label,
        ...(str(ro.hint, 100) ? { hint: str(ro.hint, 100) } : {}),
        ...(typeof ro.value === "number" && Number.isFinite(ro.value) ? { value: ro.value } : {}),
      });
    }
    if (options.length < 2) continue;
    seen.add(id);
    out.push({
      id,
      kind,
      title,
      ...(str(r.hint, 160) ? { hint: str(r.hint, 160) } : {}),
      ...(r.multi === true ? { multi: true } : {}),
      ...(kind === "product" && str(r.product, 120) ? { product: str(r.product, 120) } : {}),
      options: kind === "tie" ? TIE_OPTIONS : options,
    });
  }
  if (!out.some((q) => q.kind === "tie")) out.unshift({ id: "tie", kind: "tie", title: "How do you know them?", options: TIE_OPTIONS });
  return out.length >= 2 ? out : null;
}
