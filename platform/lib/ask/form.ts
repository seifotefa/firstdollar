/**
 * The "ask your people" form: a link the creator shares through their usual
 * channels (texts, DMs, group chats). Friends, family and followers tap
 * through multiple-choice questions generated for this creator
 * (lib/ask/questions.ts); the answers feed the model's warm network and the
 * fit of each product idea. Safe to import from client and server.
 */

import { TIE_OPTIONS, type Question } from "./questions";

export type Tie = "close" | "friend" | "acquaintance" | "follower";
export type WouldBuy = "yes" | "maybe" | "no";
export type ProductAnswer = "yes" | "maybe" | "free" | "no";

export const TIES = TIE_OPTIONS.map((o) => ({ value: o.id as Tie, label: o.label, hint: o.hint ?? "" }));

/** What a form is public about: enough to greet the person answering, and the questions. */
export type PublicForm = {
  id: string;
  creator_first_name: string;
  created_at: string;
  questions: Question[];
  /** 1 = the creator's own link. 2 and 3 are the shorter forms people pass on. */
  degree: number;
  /** Who sent this link. Null on the creator's own form. */
  referrer_name: string | null;
  reach_target: string | null;
};

/** One question they actually answered, in the words on the form. */
export type NetworkAnswer = { question: string; answer: string };

/** One person in the referral graph. `parent` is "you" or another node's id. */
export type NetworkNode = {
  id: string;
  name: string;
  degree: number;
  tie: Tie | null;
  would_buy: WouldBuy | null;
  /** Dollars they named. Null when they skipped or said no. */
  price: number | null;
  parent: string;
  help_with: string;
  vouch: string;
  products: { name: string; answer: ProductAnswer }[];
  intros: string[];
  intro_mode: "introduce" | "pass_on" | null;
  /** They sent the shorter form one hop further. */
  passed_on: boolean;
  /** Every answer, question first, so the creator can see why. */
  said: NetworkAnswer[];
};

/** How this person changes the model's warm network. Later hops are acquaintances, never close. */
export function hopWeight(n: Pick<NetworkNode, "degree" | "tie">): { label: string; rate: string; why: string } {
  if (n.degree >= 2) {
    return {
      label: "Acquaintance",
      rate: "0.5×",
      why: "They heard about it through someone else. The model counts them as an acquaintance, at half the rate of a person you can message yourself.",
    };
  }
  if (n.tie === "close") return { label: "Close", rate: "2×", why: "A close friend or family. The model counts them at twice the rate." };
  if (n.tie === "acquaintance") return { label: "Acquaintance", rate: "0.5×", why: "You've met. The model counts them at half the rate." };
  if (n.tie === "follower") {
    return { label: "Follower", rate: "not counted", why: "They follow you online. They don't add to the people you can message." };
  }
  if (n.tie === "friend") return { label: "Friend", rate: "1×", why: "Someone you know. The model counts them at the normal rate." };
  return { label: "Answered", rate: "1×", why: "The model counts them at the normal rate." };
}

/** Option ids picked, per question id. */
export type Choices = Record<string, string[]>;

export type FormAnswers = {
  tie: Tie;
  /** The topics they picked, as text. */
  help_with: string;
  /** Best answer across the product questions; null when they skipped them all. */
  would_buy: WouldBuy | null;
  /** Dollars. Null when they skipped. */
  price: number | null;
  /** Optional sentence vouching for the creator. */
  vouch: string;
  /** OK to show the vouch on the creator's product page. */
  vouch_public: boolean;
  /** Optional first name, so the creator knows who said it. */
  first_name: string;
  /** Raw picks. Absent on answers from the first, fixed form. */
  choices?: Choices;
  /** Product name → their answer. */
  product_interest?: Record<string, ProductAnswer>;
  /** How many people they know who'd want it too (forms without an intro question). */
  would_share?: number | null;
  /** People they know whom the creator wants to reach. Null when they said no or skipped. */
  intro?: { mode: "introduce" | "pass_on"; names: string[] } | null;
  review?: WouldBuy | null;
  /** Labels of the traits they picked. */
  traits?: string[];
};

export type FormResponse = FormAnswers & { id: string; form_id: string; created_at: string };

export const LIMITS = { vouch: 400, first_name: 40, intro_name: 40, intro_names: 3 };

/** Validates a submission against the form's questions. Returns the clean answers or an error. */
export function parseAnswers(
  raw: unknown,
  questions: Question[],
): { ok: true; answers: FormAnswers } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const rawChoices = (r.choices && typeof r.choices === "object" ? r.choices : {}) as Record<string, unknown>;

  const choices: Choices = {};
  for (const q of questions) {
    const picked = rawChoices[q.id];
    const list = (Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : []).filter(
      (v): v is string => typeof v === "string" && q.options.some((o) => o.id === v),
    );
    const unique = [...new Set(list)].slice(0, q.multi ? q.options.length : 1);
    if (unique.length) choices[q.id] = unique;
  }

  const first = (kind: Question["kind"]) => {
    const q = questions.find((x) => x.kind === kind);
    const id = q && choices[q.id]?.[0];
    return q && id ? { q, opt: q.options.find((o) => o.id === id)! } : null;
  };
  const labels = (kind: Question["kind"]) =>
    questions
      .filter((q) => q.kind === kind)
      .flatMap((q) => (choices[q.id] ?? []).map((id) => q.options.find((o) => o.id === id)!))
      .filter((o) => o.id !== "none")
      .map((o) => o.label);

  const asksTie = questions.some((q) => q.kind === "tie");
  const tie = (first("tie")?.opt.id as Tie | undefined) ?? (asksTie ? undefined : "acquaintance");
  if (!tie) return { ok: false, error: "Pick how you know them." };

  const product_interest: Record<string, ProductAnswer> = {};
  let best: WouldBuy | null = null;
  const rank = { yes: 3, maybe: 2, free: 1, no: 1 } as const;
  for (const q of questions.filter((x) => x.kind === "product")) {
    const a = choices[q.id]?.[0] as ProductAnswer | undefined;
    if (!a) continue;
    if (q.product) product_interest[q.product] = a;
    const as: WouldBuy = a === "yes" ? "yes" : a === "maybe" ? "maybe" : "no";
    if (!best || rank[as] > rank[best]) best = as;
  }

  const price = first("price")?.opt.value ?? null;
  const share = first("share")?.opt.value ?? null;
  const review = (first("review")?.opt.id as WouldBuy | undefined) ?? null;
  const introMode = first("intro")?.opt.id;
  const introNames =
    introMode === "introduce"
      ? [...new Set((Array.isArray(r.intro_names) ? r.intro_names : []).map((n) => text(n, LIMITS.intro_name)).filter(Boolean))].slice(0, LIMITS.intro_names)
      : [];
  const intro = introMode === "introduce" || introMode === "pass_on" ? { mode: introMode as "introduce" | "pass_on", names: introNames } : null;
  const firstName = text(r.first_name, LIMITS.first_name).split(/\s+/)[0] ?? "";
  if (introNames.length && !firstName) return { ok: false, error: "Add your first name, so they know who's introducing them." };

  return {
    ok: true,
    answers: {
      tie,
      help_with: labels("topics").join(" · "),
      would_buy: best,
      price: best === "no" ? null : price,
      vouch: text(r.vouch, LIMITS.vouch),
      vouch_public: r.vouch_public === true,
      first_name: firstName,
      choices,
      product_interest,
      would_share: share,
      intro,
      review,
      traits: labels("traits").slice(0, 3),
    },
  };
}

// ---------- summary and model mapping ----------

export type Count = { label: string; n: number };

export type AskSummary = {
  n: number;
  know_personally: number;
  close: number;
  acquaintance: number;
  would_buy_yes: number;
  would_buy_maybe: number;
  /** Median of the prices people named (yes or maybe only). */
  median_price: number | null;
  vouches: { text: string; first_name: string; public: boolean }[];
  asks: string[];
  /** Per product idea: how many said yes / maybe / answered. */
  products: { name: string; yes: number; maybe: number; free: number; answered: number }[];
  topics: Count[];
  traits: Count[];
  /** People who'd review it if given it free. */
  reviewers: number;
  /** Sum of "people I know who'd want it too", plus named intros. */
  referrals: number;
  /** Friends who can introduce the creator to people they want to reach, with who. */
  connectors: { id: string; first_name: string; tie: Tie; mode: "introduce" | "pass_on"; names: string[] }[];
  /** Named people the creator can be introduced to. */
  intro_names: number;
};

const tally = (items: string[]): Count[] => {
  const m = new Map<string, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return [...m].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
};

export function summarise(responses: FormResponse[]): AskSummary {
  const prices = responses
    .filter((r) => r.would_buy && r.would_buy !== "no" && r.price != null && r.price > 0)
    .map((r) => r.price!)
    .sort((a, b) => a - b);
  const products = new Map<string, { yes: number; maybe: number; free: number; answered: number }>();
  for (const r of responses) {
    for (const [name, a] of Object.entries(r.product_interest ?? {})) {
      const p = products.get(name) ?? { yes: 0, maybe: 0, free: 0, answered: 0 };
      p.answered += 1;
      if (a === "yes") p.yes += 1;
      if (a === "maybe") p.maybe += 1;
      if (a === "free") p.free += 1;
      products.set(name, p);
    }
  }
  return {
    n: responses.length,
    know_personally: responses.filter((r) => r.tie !== "follower").length,
    close: responses.filter((r) => r.tie === "close").length,
    acquaintance: responses.filter((r) => r.tie === "acquaintance").length,
    would_buy_yes: responses.filter((r) => r.would_buy === "yes").length,
    would_buy_maybe: responses.filter((r) => r.would_buy === "maybe").length,
    median_price: prices.length ? prices[Math.floor((prices.length - 1) / 2)] : null,
    vouches: responses
      .filter((r) => r.vouch)
      .map((r) => ({ text: r.vouch, first_name: r.first_name, public: r.vouch_public })),
    asks: responses.map((r) => r.help_with).filter(Boolean),
    products: [...products].map(([name, p]) => ({ name, ...p })).sort((a, b) => b.yes + b.maybe / 2 - (a.yes + a.maybe / 2)),
    topics: tally(responses.flatMap((r) => (r.help_with ? r.help_with.split(" · ") : []))),
    traits: tally(responses.flatMap((r) => r.traits ?? [])),
    reviewers: responses.filter((r) => r.review === "yes").length,
    referrals: responses.reduce((s, r) => s + (r.would_share ?? 0) + (r.intro?.names.length ?? 0), 0),
    connectors: responses
      .filter((r) => r.intro)
      .map((r) => ({ id: r.id, first_name: r.first_name, tie: r.tie, mode: r.intro!.mode, names: r.intro!.names })),
    intro_names: responses.reduce((s, r) => s + (r.intro?.names.length ?? 0), 0),
  };
}

/**
 * A product's fit from the form, blended with the fit it already has.
 * Each answer scores yes 1, maybe 0.6, free-only 0.2, no 0; the form's mean
 * gets weight n against a prior worth 5 answers, so a couple of friends
 * nudge the fit and twenty move it. Null when nobody answered for it.
 */
export function formFit(
  summary: AskSummary,
  product: string,
  prior: { mean: number; sd: number },
): { mean: number; sd: number; source: string } | null {
  const p = summary.products.find((x) => x.name === product);
  if (!p || !p.answered) return null;
  const score = (p.yes + 0.6 * p.maybe + 0.2 * p.free) / p.answered;
  const k = 5;
  const mean = (prior.mean * k + score * p.answered) / (k + p.answered);
  const sd = Math.max(0.08, prior.sd * Math.sqrt(k / (k + p.answered)));
  return {
    mean: Math.round(Math.min(0.97, Math.max(0.03, mean)) * 1000) / 1000,
    sd: Math.round(sd * 1000) / 1000,
    source: `form, ${p.answered} answer${p.answered === 1 ? "" : "s"}`,
  };
}

export type WarmNetwork = {
  known_personally_share: number;
  reachable_contacts: number;
  close_contacts?: number;
  acquaintance_contacts?: number;
  source: string;
  notes: string;
};

/**
 * The model's `warm_network` block (model/schema.md) from the creator's own
 * count of people they can message plus the form answers.
 *
 * - reachable_contacts: the creator's number, never fewer than the people who
 *   answered and know them personally.
 * - close / acquaintance split: counted from the answers (a floor; the rest of
 *   the contacts count at the neutral 1x).
 * - intros: people friends named and can introduce. Friends of friends, so
 *   they go into acquaintance_contacts (0.5x) and add the same count to
 *   reachable_contacts, as data-agent asked.
 * - known_personally_share: contacts / (contacts + typical views per post), an
 *   estimate of how much of a launch's reach already knows the creator. With no
 *   audience it is 1.0, as in the model's zero_audience example.
 */
export function toWarmNetwork(
  responses: FormResponse[],
  reachable: number | null | undefined,
  typicalViews: number | null | undefined,
  hops: NetworkNode[] = [],
): WarmNetwork | null {
  const s = summarise(responses);
  const later = hops.filter((n) => n.degree >= 2);
  const answered = new Set(later.map((n) => n.name.trim().toLowerCase()).filter((n) => n && n !== "someone"));
  const stillNamed = responses.flatMap((r) => r.intro?.names ?? []).filter((n) => !answered.has(n.trim().toLowerCase()));
  // A named intro who already answered a later hop is that hop, not a second person.
  const extra = stillNamed.length + later.length;
  const direct = Math.max(Math.round(reachable ?? 0), s.know_personally);
  const contacts = direct + extra;
  if (contacts <= 0) return null;
  const acquaintances = s.acquaintance + extra;
  const views = Math.max(0, typicalViews ?? 0);
  const share = Math.round((contacts / (contacts + views)) * 1000) / 1000;
  const shown = later.slice(0, 8).map((n) => {
    const via = n.parent === "you" ? "you" : (hops.find((p) => p.id === n.parent)?.name ?? "someone");
    const want = n.would_buy === "yes" ? "would want it" : n.would_buy === "maybe" ? "might want it" : n.would_buy === "no" ? "said it isn't for them" : "didn't say";
    return `${n.name} through ${via} (${want})`;
  });
  return {
    known_personally_share: share,
    reachable_contacts: contacts,
    ...(s.close ? { close_contacts: s.close } : {}),
    ...(acquaintances ? { acquaintance_contacts: acquaintances } : {}),
    source: s.n || later.length ? "form" : "creator estimate",
    notes:
      `${direct} people the creator can message directly` +
      (stillNamed.length ? `, plus ${stillNamed.length} named and not heard from yet (acquaintances)` : "") +
      (later.length ? `, plus ${later.length} who answered a hop out (acquaintances): ${shown.join("; ")}${later.length > shown.length ? `; and ${later.length - shown.length} more` : ""}` : "") +
      (s.n
        ? `. ${s.n} answered the creator's own link (${s.close} close, ${s.acquaintance} acquaintances, ` +
          `${s.would_buy_yes} would buy, ${s.would_buy_maybe} maybe` +
          (s.median_price != null ? `, median price named $${s.median_price}` : "") +
          ")"
        : "") +
      ".",
  };
}
