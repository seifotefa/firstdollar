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
  "share", // how many people they'd forward it to (forms without a target)
  "intro", // do they know someone the creator wants to reach → named intros
  "where", // where they see the creator (multi)
  "traits", // what the creator is like (multi)
  "review", // would they review it if given it free
  "reaction", // a cold read of the offer, for people who don't know the creator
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
/** "Students going to hackathons" → "students going to hackathons", but leaves "IB analysts" alone. */
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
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

/** Who the creator wants to reach: what they said on step 2, else the first named segment of their ideas or audience. */
export function reachTarget(p: ModelProfile): string | null {
  const own = typeof p.reach_target === "string" ? p.reach_target.trim() : "";
  if (own) return own;
  const seg = p.candidate_products?.map((c) => c.target_segment).find((s) => s && !/^(all|all segments|other)$/i.test(s));
  if (seg) return seg;
  const aud = p.audience?.segments?.find((s) => !/^other$/i.test(s.name))?.name;
  return aud ?? null;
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

  const target = reachTarget(p);
  if (target) {
    // The bridge: friends are how the creator reaches the people they want, not only buyers themselves.
    qs.push({
      id: "intro",
      kind: "intro",
      title: `Do you know someone who's ${lowerFirst(target)}?`,
      hint: `${name} wants to reach people like this. You'd only pass a message along, and you'll pick who.`,
      options: [
        { id: "introduce", label: "Yes, I could introduce them", hint: "You'll add their first names next" },
        { id: "pass_on", label: "Maybe, I'd pass it around", hint: "Group chats, coworkers, a club" },
        { id: "no", label: "Not that I can think of" },
      ],
    });
  } else {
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
  }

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

/** Facts baked into a link, so a stranger can react to the offer without knowing the creator. */
export type Pitch = {
  role: string | null;
  built: string | null;
  offer: string | null;
  price: string | null;
};

const sentence = (s: string | null | undefined) => {
  const t = s?.trim().replace(/[.]+$/, "") ?? "";
  return t || null;
};

/** "I am a software engineer at Stripe" → "a software engineer at Stripe". */
function rolePhrase(raw: string | null): string | null {
  if (!raw) return null;
  let s = raw.trim().replace(/[.]+$/, "");
  s = s.replace(/^i(?:'m| am| work as)\s+(?:an?\s+)?/i, "").replace(/^an?\s+/i, "");
  if (!s || /^i\b/i.test(s)) return null;
  return clip(s, 80);
}

/** One line a stranger can judge: role, what they've built, the thing, the price. */
export function pitchLine(pitch: Pitch | null, target: string | null): string {
  const role = rolePhrase(pitch?.role ?? null);
  const built = sentence(pitch?.built);
  const offer = sentence(pitch?.offer);
  const price = sentence(pitch?.price);
  const shown = role && /^[A-Z][a-z]/.test(role) ? `${role.charAt(0).toLowerCase()}${role.slice(1)}` : role;
  const who = shown ? `${/^[aeiou]/i.test(shown) ? "An" : "A"} ${shown}` : "Someone";
  const did = built ? `, who's built ${built},` : "";
  const thing = offer ? `“${clip(offer, 70)}”` : target ? `something for ${lowerFirst(target)}` : "this";
  const cost = price ? ` for ${price}` : "";
  return `${who}${did} sold you ${thing}${cost}.`;
}

export function pitchFrom(p: ModelProfile): Pitch {
  const builtBits: string[] = [];
  for (const e of p.experience ?? []) {
    const outcome = e.outcomes?.find((o) => (typeof o === "string" ? o.trim() : o?.text?.trim()));
    const text = typeof outcome === "string" ? outcome : outcome && typeof outcome === "object" ? outcome.text : "";
    const bit = sentence(text) ?? sentence(e.topic);
    if (bit) builtBits.push(bit);
    if (builtBits.length === 2) break;
  }
  if (!builtBits.length) {
    const cred = sentence(p.interview?.credibility?.split(/[.!?]/)[0]);
    if (cred && cred.length <= 120) builtBits.push(cred);
  }
  const ideas = p.candidate_products?.length ? p.candidate_products : (p.product_ideas ?? []);
  const idea = ideas.find((i) => i.name?.trim());
  const price = idea?.price && idea.price > 0 ? `$${Math.round(idea.price)}` : null;
  return {
    role: rolePhrase(p.creator?.occupation ?? null),
    built: builtBits.length ? clip(builtBits.slice(0, 2).join(" and "), 120) : null,
    offer: idea?.name?.trim() ? clip(idea.name.trim(), 80) : null,
    price,
  };
}

export function sanitizePitch(raw: unknown): Pitch | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const pitch: Pitch = { role: s(r.role, 80), built: s(r.built, 120), offer: s(r.offer, 80), price: s(r.price, 16) };
  return pitch.role || pitch.built || pitch.offer || pitch.price ? pitch : null;
}

/**
 * The form a person sends onward. These people usually don't know the creator,
 * so the questions are the offer: who sells it, what they've built, the price,
 * and how that lands. Degree 3 is the last hop.
 */
export function forwardQuestions(degree: number, pitch: Pitch | null, target: string | null): Question[] {
  const line = pitchLine(pitch, target);
  const offer = pitch?.offer ?? undefined;
  if (degree >= 3) {
    return [
      {
        id: "p0",
        kind: "product",
        ...(offer ? { product: offer } : {}),
        title: `${line} What's your reaction?`,
        hint: "You don't have to know them.",
        options: [
          { id: "yes", label: "I'd pay that" },
          { id: "maybe", label: "I'd look, not buy yet" },
          { id: "free", label: "Only if it were cheaper" },
          { id: "no", label: "Not for me" },
        ],
      },
      {
        id: "react",
        kind: "reaction",
        title: "What would you need to believe first?",
        options: [
          { id: "work", label: "That the work is real" },
          { id: "price", label: "That the price is fair" },
          { id: "fit", label: "That it's actually for me" },
          { id: "no", label: "Nothing would get me there" },
        ],
      },
      {
        id: "intro",
        kind: "intro",
        title: "Anyone this offer is obviously for?",
        hint: "The chain stops here. A first name is enough, and nothing is sent.",
        options: [
          { id: "introduce", label: "Yes, one person", hint: "You'll add their first name" },
          { id: "pass_on", label: "I'll mention it myself" },
          { id: "no", label: "No, this is the end" },
        ],
      },
    ];
  }
  return [
    {
      id: "p0",
      kind: "product",
      ...(offer ? { product: offer } : {}),
      title: `${line} How would you feel?`,
      options: [
        { id: "yes", label: "I'd buy it" },
        { id: "maybe", label: "I'd want to see it" },
        { id: "free", label: "Only if it cost less" },
        { id: "no", label: "Not for me" },
      ],
    },
    {
      id: "react",
      kind: "reaction",
      title: "What would actually decide it?",
      options: [
        { id: "work", label: "What they've already built" },
        { id: "price", label: "The price" },
        { id: "fit", label: "That it's for someone like me" },
        { id: "no", label: "Nothing here would" },
      ],
    },
    {
      id: "intro",
      kind: "intro",
      title: "Who else should hear this offer?",
      hint: "Not about who you know the seller through. Just who this price and this thing is for.",
      options: [
        { id: "introduce", label: "I know someone", hint: "You'll add their first name" },
        { id: "pass_on", label: "I'll pass it on" },
        { id: "no", label: "Not right now" },
      ],
    },
  ];
}

/**
 * The live crowd form (/crowd's QR code). The room doesn't know the creator, so
 * no "how do you know them": the model's top 3 at their price, then what would
 * decide it. Four taps. Answers count as strangers (tie "follower", full weight).
 */
export function crowdQuestions(p: ModelProfile): Question[] {
  const name = p.creator?.name?.trim().split(/\s+/)[0] || "them";
  const all = ideasFor(p);
  const byName = new Map((p.candidate_products ?? []).map((c) => [c.name.trim().toLowerCase(), c]));
  const top = (p.model_run?.top3 ?? [])
    .map((t) => {
      const c = byName.get(t.name.trim().toLowerCase());
      return { name: t.name, type: c?.type ?? t.type, price: c?.price ?? null, target_segment: c?.target_segment };
    })
    .slice(0, 3);
  const ideas: Idea[] = top.length >= 2 ? top : all.slice(0, 3);
  const qs: Question[] = ideas.map((idea, i) => {
    const noun = TYPE_NOUN[idea.type] ?? "product";
    const price = idea.price && idea.price > 0 ? `$${Math.round(idea.price)}` : null;
    return {
      id: `p${i}`,
      kind: "product",
      product: idea.name,
      title: price ? `Would you pay ${price} for “${clip(idea.name, 70)}”?` : `Would you buy “${clip(idea.name, 70)}”?`,
      hint: `A ${noun} from ${name}, someone you've never met${idea.target_segment && idea.target_segment !== "all segments" ? `. For ${idea.target_segment.toLowerCase()}` : ""}.`,
      options: [
        { id: "yes", label: "Yes, I'd buy it" },
        { id: "maybe", label: "Maybe, I'd want to see it" },
        { id: "free", label: "Only if it cost less" },
        { id: "no", label: "Not for me" },
      ],
    };
  });
  qs.push({
    id: "react",
    kind: "reaction",
    title: `What would make you buy from a stranger?`,
    options: [
      { id: "work", label: "Proof the work is real" },
      { id: "price", label: "A lower price" },
      { id: "fit", label: "That it's made for someone like me" },
      { id: "no", label: "Nothing would" },
    ],
  });
  return qs;
}

// ---------- server-side check of a question set sent by the creator ----------

const ID = /^[a-z0-9_]{1,24}$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Cleans a question set from the client. Returns null when it isn't usable. */
export function sanitizeQuestions(raw: unknown, opts: { cold?: boolean } = {}): Question[] | null {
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
  if (!opts.cold && !out.some((q) => q.kind === "tie")) out.unshift({ id: "tie", kind: "tie", title: "How do you know them?", options: TIE_OPTIONS });
  return out.length >= 2 ? out : null;
}
