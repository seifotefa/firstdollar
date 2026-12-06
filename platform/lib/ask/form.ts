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
  /** A live crowd demo form: the form says so at the top, and nothing on it is required but the taps. */
  demo?: boolean;
};

/** Longest free text shown on the big screen (names, lines about the creator). */
export const SCREEN_MAX = 80;

/** Free text as it may appear on a shared screen: one line, cut to SCREEN_MAX characters. */
export function screenText(v: string | null | undefined, max = SCREEN_MAX): string {
  const t = (v ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}\u2026` : t;
}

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
  /** Phone or email for each named intro, where the friend gave one (same order as `intros`). */
  intro_contacts: (string | null)[];
  intro_mode: "introduce" | "pass_on" | null;
  /** Their own phone or email, left so the creator can tell them when it launches. Creator-only. */
  contact: string | null;
  /** Later hops: what they'd need to believe first ("work", "price", "fit", "no"). */
  reaction: string | null;
  /** They sent the shorter form one hop further. */
  passed_on: boolean;
  /** Every answer, question first, so the creator can see why. */
  said: NetworkAnswer[];
};

/** How this person changes the model's warm network. Later hops are acquaintances, never close. */
export function hopWeight(n: Pick<NetworkNode, "degree" | "tie" | "contact">): { label: string; rate: string; why: string } {
  if (n.degree >= 2 && n.contact) {
    return {
      label: "Acquaintance",
      rate: "0.5×",
      why: "They heard about it through someone else and left a way to reach them, so you can message them yourself. The model counts them as an acquaintance, at half the rate.",
    };
  }
  if (n.degree >= 2) {
    return {
      label: "Referral chain",
      rate: "chain",
      why: "They heard about it through someone else and you can't message them. The model counts them in the referral chain: they hear about it only if someone passes it on.",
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
  intro?: { mode: "introduce" | "pass_on"; names: string[]; contacts?: (string | null)[] } | null;
  /** Their own phone or email: "tell me when it launches". Creator-only, never shown on the product page. */
  contact?: string | null;
  review?: WouldBuy | null;
  /** Labels of the traits they picked. */
  traits?: string[];
};

export type FormResponse = FormAnswers & { id: string; form_id: string; created_at: string };

export const LIMITS = { vouch: 400, first_name: 40, intro_name: 40, intro_names: 3, contact: 80 };

/** A phone number (7 to 15 digits) or an email address, cleaned; null when it is neither. */
export function cleanContact(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, LIMITS.contact);
  if (!t) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return t.toLowerCase();
  const digits = t.replace(/[^\d]/g, "");
  if (digits.length >= 7 && digits.length <= 15 && /^[+\d\s().-]+$/.test(t)) return (t.trim().startsWith("+") ? "+" : "") + digits;
  return null;
}

/** Validates a submission against the form's questions. Returns the clean answers or an error. */
export function parseAnswers(
  raw: unknown,
  questions: Question[],
  opts: { cold?: boolean } = {},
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
  const tie = (first("tie")?.opt.id as Tie | undefined) ?? (asksTie ? undefined : opts.cold ? "follower" : "acquaintance");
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
  // Names and their optional phone/email, kept in step; a repeated name keeps its first contact.
  const rawNames = Array.isArray(r.intro_names) ? r.intro_names : [];
  const rawContacts = Array.isArray(r.intro_contacts) ? r.intro_contacts : [];
  const introPeople: { name: string; contact: string | null }[] = [];
  if (introMode === "introduce") {
    rawNames.forEach((n, i) => {
      const name = text(n, LIMITS.intro_name);
      if (!name || introPeople.some((p) => p.name.toLowerCase() === name.toLowerCase())) return;
      if (introPeople.length < LIMITS.intro_names) introPeople.push({ name, contact: cleanContact(rawContacts[i]) });
    });
  }
  const introNames = introPeople.map((p) => p.name);
  const introContacts = introPeople.map((p) => p.contact);
  const intro =
    introMode === "introduce" || introMode === "pass_on"
      ? { mode: introMode as "introduce" | "pass_on", names: introNames, ...(introContacts.some(Boolean) ? { contacts: introContacts } : {}) }
      : null;
  if (typeof r.contact === "string" && r.contact.trim() && !cleanContact(r.contact)) {
    return { ok: false, error: "That doesn't look like a phone number or an email." };
  }
  // First name is optional, even when naming people for an intro (the creator sees "Someone").
  const firstName = text(r.first_name, LIMITS.first_name).split(/\s+/)[0] ?? "";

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
      contact: cleanContact(r.contact),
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
 * How much one answer moves an idea's fit, by who gave it. Close friends and
 * family say yes to be kind, so their answer counts for half; a friend 0.75;
 * someone who has only met the creator, a follower, or a stranger a hop out
 * counts in full. (Platform assumption, flagged to data-agent.)
 */
export const FIT_WEIGHT: Record<Tie, number> = { close: 0.5, friend: 0.75, acquaintance: 1, follower: 1 };
const FIT_SCORE: Record<ProductAnswer, number> = { yes: 1, maybe: 0.6, free: 0.2, no: 0 };
const nameKey = (s: string) => s.trim().toLowerCase();

export type FitTally = Map<string, { weight: number; score: number; n: number; cold: number }>;

/**
 * Every "would you pay for this?" answer, per product: the creator's own link
 * (weighted by tie) and the later hops (strangers, full weight). Later hops
 * answer about the offer in the pitch, keyed by its name.
 */
export function fitTallies(responses: FormResponse[], hops: NetworkNode[] = []): FitTally {
  const t: FitTally = new Map();
  const add = (product: string, w: number, a: ProductAnswer, cold: boolean) => {
    const k = nameKey(product);
    if (!k || !(a in FIT_SCORE)) return;
    const row = t.get(k) ?? { weight: 0, score: 0, n: 0, cold: 0 };
    row.weight += w;
    row.score += w * FIT_SCORE[a];
    row.n += 1;
    if (cold) row.cold += 1;
    t.set(k, row);
  };
  for (const r of responses) {
    for (const [name, a] of Object.entries(r.product_interest ?? {})) add(name, FIT_WEIGHT[r.tie] ?? 1, a, false);
  }
  for (const n of hops) {
    if (n.degree < 2) continue;
    for (const p of n.products) add(p.name, 1, p.answer, true);
  }
  return t;
}

/**
 * A product's fit from the form, blended with the fit it already has.
 * Each answer scores yes 1, maybe 0.6, free-only 0.2, no 0, weighted by who
 * gave it (FIT_WEIGHT); the form's weighted mean gets the answers' total
 * weight against a prior worth 5 answers, so a couple of friends nudge the
 * fit and twenty strangers move it. Null when nobody answered for it.
 */
export function formFit(
  tally: FitTally,
  product: string,
  prior: { mean: number; sd: number },
): { mean: number; sd: number; source: string } | null {
  const p = tally.get(nameKey(product));
  if (!p || !p.n || p.weight <= 0) return null;
  const k = 5;
  const mean = (prior.mean * k + p.score) / (k + p.weight);
  const sd = Math.max(0.08, prior.sd * Math.sqrt(k / (k + p.weight)));
  return {
    mean: Math.round(Math.min(0.97, Math.max(0.03, mean)) * 1000) / 1000,
    sd: Math.round(sd * 1000) / 1000,
    source: `form, ${p.n} answer${p.n === 1 ? "" : "s"}${p.cold ? ` (${p.cold} a hop out)` : ""}, close friends at half weight`,
  };
}

/** Observed figures for one hop of the launch (model/schema.md, warm_network.referral_observed). */
export type ReferralHop = { hop: number; sent: number; opened: number; bought: number; reshared: number };

export type WarmNetwork = {
  known_personally_share: number;
  reachable_contacts: number;
  close_contacts?: number;
  acquaintance_contacts?: number;
  source: string;
  notes: string;
  /** The model's referral chain (model/referral.py): people who opted in, who pass it on. */
  referral?: { enabled: boolean; opted_in_contacts: number } | null;
  referral_observed?: ReferralHop[] | null;
};

/** Keeps the observed hops the model accepts: 1, 2, 3 in order, opened <= sent, bought and reshared <= opened. */
export function cleanObserved(rows: ReferralHop[] | null | undefined): ReferralHop[] | null {
  const out: ReferralHop[] = [];
  for (const r of rows ?? []) {
    const w = (v: number) => Math.max(0, Math.round(Number(v) || 0));
    const sent = w(r.sent);
    if (!sent) break;
    const opened = Math.min(sent, w(r.opened));
    out.push({ hop: out.length + 1, sent, opened, bought: Math.min(opened, w(r.bought)), reshared: Math.min(opened, w(r.reshared)) });
  }
  return out.length ? out : null;
}

/**
 * Who is further out than the creator's own link: people who answered a later
 * hop, and people anyone named for an intro (minus those who then answered).
 * Those with a phone or email can be messaged; the rest are the referral chain.
 */
export function reachOf(responses: FormResponse[], hops: NetworkNode[]) {
  const later = hops.filter((n) => n.degree >= 2);
  const answered = new Set(later.map((n) => nameKey(n.name)).filter((n) => n && n !== "someone"));
  const seen = new Set<string>();
  const named = [
    ...responses.flatMap((r) => (r.intro?.names ?? []).map((name, i) => ({ name, contact: r.intro?.contacts?.[i] ?? null }))),
    ...later.flatMap((n) => n.intros.map((name, i) => ({ name, contact: n.intro_contacts?.[i] ?? null }))),
  ].filter((x) => {
    if (answered.has(nameKey(x.name))) return false;
    const k = x.contact ?? `name:${nameKey(x.name)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const laterReach = later.filter((n) => n.contact);
  const namedReach = named.filter((x) => x.contact);
  return { later, named, laterReach, namedReach, chain: later.length - laterReach.length + named.length - namedReach.length };
}

/**
 * The model's `warm_network` block (model/schema.md) from the creator's own
 * count of people they can message, the form answers, and the referral tree.
 *
 * Reachable contacts are people the creator can message directly:
 * - their own number, never fewer than the people who answered and know them;
 * - plus followers who answered and left a phone or email;
 * - plus anyone further out with a phone or email: a later-hop person who left
 *   theirs, or a named intro whose friend gave one. They count as
 *   acquaintances (0.5x).
 *
 * Everyone further out without a way to reach them is not a contact. They are
 * what the referral chain models: `referral.opted_in_contacts` are the people
 * who said they'd want it or asked to hear at launch, and the model simulates
 * them passing it on, hop by hop (model/referral.py).
 *
 * known_personally_share: contacts / (contacts + typical views per post), an
 * estimate of how much of a launch's reach already knows the creator. With no
 * audience it is 1.0, as in the model's zero_audience example.
 */
export function toWarmNetwork(
  responses: FormResponse[],
  reachable: number | null | undefined,
  typicalViews: number | null | undefined,
  hops: NetworkNode[] = [],
  observed: ReferralHop[] | null = null,
): WarmNetwork | null {
  const s = summarise(responses);
  const { later, named, laterReach, namedReach } = reachOf(responses, hops);
  const followersReach = responses.filter((r) => r.tie === "follower" && r.contact).length;
  const chainOnly = later.length - laterReach.length + named.length - namedReach.length;

  const direct = Math.max(Math.round(reachable ?? 0), s.know_personally);
  const extra = laterReach.length + namedReach.length;
  const contacts = direct + followersReach + extra;
  if (contacts <= 0) return null;
  const acquaintances = s.acquaintance + extra;
  const views = Math.max(0, typicalViews ?? 0);
  const share = Math.round((contacts / (contacts + views)) * 1000) / 1000;

  // Opted in: answered the creator's link and would want it (or left a way to tell them), plus later hops who left one.
  const opted = responses.filter((r) => r.would_buy === "yes" || r.would_buy === "maybe" || !!r.contact).length + laterReach.length;
  // After launch, the people actually messaged at hop 1 are the opted-in group when the form has fewer.
  const seen1 = cleanObserved(observed);
  const optedIn = Math.min(contacts, Math.max(opted, seen1?.[0]?.sent ?? 0));
  const referral = optedIn > 0 ? { enabled: true, opted_in_contacts: optedIn } : null;
  const obs = referral ? seen1 : null;

  return {
    known_personally_share: share,
    reachable_contacts: contacts,
    ...(s.close ? { close_contacts: s.close } : {}),
    ...(acquaintances ? { acquaintance_contacts: acquaintances } : {}),
    source: s.n || later.length ? "form" : "creator estimate",
    notes:
      `${direct} people the creator can message directly` +
      (followersReach ? `, plus ${followersReach} follower${followersReach === 1 ? "" : "s"} who left a phone or email` : "") +
      (extra ? `, plus ${extra} further out with a phone or email (acquaintances)` : "") +
      (chainOnly ? `. ${chainOnly} more heard about it through someone else and can't be messaged: the referral chain, not contacts` : "") +
      (s.n
        ? `. ${s.n} answered the creator's own link (${s.close} close, ${s.acquaintance} acquaintances, ` +
          `${s.would_buy_yes} would buy, ${s.would_buy_maybe} maybe` +
          (s.median_price != null ? `, median price named $${s.median_price}` : "") +
          ")"
        : "") +
      (referral ? `. ${optedIn} opted in to hear at launch` : "") +
      ".",
    referral,
    ...(obs ? { referral_observed: obs } : {}),
  };
}
