// recommendTop3: generate candidates, run the model, return its 3 best products in the model's order,
// plus the best pick and the fastest first dollar so the creator can choose.
// recommendOne is a thin wrapper kept until platform migrates.
import { runModel } from "../model";
import { type CandidateProduct, type ModelResult, type Profile, type ProfileInput, ProfileSchema, type Ticket } from "../types";
import { generateCandidates, scoreFit } from "./candidates";

export const FIRST_SALE_CUM = 0.69; // cumulative expected sales giving ≈50% chance of ≥1 sale (1 - e^-0.69)
export const MIN_P_FIRST_SALE = 0.5;
const MAX_FIX_ROUNDS = 3;

export type { ProfileInput } from "../types";

export type RecommendedProduct = {
  rank: 1 | 2 | 3;
  product: CandidateProduct;
  ticket: Ticket;
  timeToFirstDollarDays: number;
  pFirstSale: number;
  expectedRevenue30d: number;
  creatorHours: number;
  why: string[];
  slow?: boolean;
  /** Set when this pick doesn't meet the bar (in budget, ≥50% chance) and only fills a slot. */
  note?: string;
};

export type RecommendResult = {
  products: RecommendedProduct[];
  /** The model's #1 among the products that fit the hours; null if none fits. */
  bestPick: RecommendedProduct | null;
  /** The eligible pick with the fewest days to a first dollar; null when it is the same product as bestPick. */
  fastestPick: RecommendedProduct | null;
  modelResult: ModelResult;
  profile: Profile;
  note?: string;
};

/** @deprecated use RecommendResult (recommendTop3). Kept until platform migrates. */
export type Recommendation = {
  product: CandidateProduct;
  ticket: Ticket;
  timeToFirstDollarDays: number;
  buildDays: number;
  launchDay: number;
  slow: boolean; // launch curve never reaches the 50% point inside 7 days
  qualified: boolean; // p(first sale) ≥ 0.5
  why: string[];
  note: string | null;
  alternatives: { name: string; timeToFirstDollarDays: number }[];
  profile: Profile; // the profile that was run, with the generated candidates
  modelResult: ModelResult;
};

/** The profile is missing something only the creator can answer. */
export class ProfileIncompleteError extends Error {
  constructor(
    readonly problems: string[],
    readonly questions: string[],
  ) {
    super(`Profile incomplete: ${problems.join("; ")}`);
    this.name = "ProfileIncompleteError";
  }
}

const QUESTIONS: [RegExp, string][] = [
  [/audience\.followers/, "How many followers do you have?"],
  [/avg_views_per_post/, "Roughly how many views does a typical post get?"],
  [/hours_per_week/, "How many hours a week can you spend on this?"],
  [/constraints\.calls/, "Are you open to 1:1 calls?"],
];
const questionFor = (problem: string) => QUESTIONS.find(([r]) => r.test(problem))?.[1] ?? problem;

/** Check what the model needs before spending any LLM calls. */
export function precheck(p: ProfileInput): string[] {
  const out: string[] = [];
  const a = p.audience;
  if (a?.followers == null) out.push("audience.followers is missing");
  const usablePosts = (a?.posts ?? []).filter((x) => !x.sponsored && x.views > 0 && !(x.tags ?? []).includes("immature")).length;
  // Zero-audience creators run on their warm network instead of views (model/examples/zero_audience.json).
  const zeroAudience = a?.followers === 0 && (p.warm_network?.reachable_contacts ?? 0) > 0;
  if (!zeroAudience && !(a?.avg_views_per_post && a.avg_views_per_post > 0) && usablePosts < 10) {
    out.push("audience.avg_views_per_post is missing (or fewer than 10 usable posts)");
  }
  if (p.constraints?.hours_per_week == null) out.push("constraints.hours_per_week is missing");
  if (typeof p.constraints?.calls !== "boolean") out.push("constraints.calls is missing");
  return out;
}

/** Fix what we can from a 400 problems list; the rest needs the creator. */
export function autoFix(profile: Profile, problems: string[]): { profile: Profile; unresolved: string[] } {
  const drop = new Set<number>();
  const products = profile.candidate_products.map((c) => ({ ...c }));
  const unresolved: string[] = [];
  for (const problem of problems) {
    const m = problem.match(/^candidate_products\[(\d+)\]\.?(\w+)?/);
    if (!m) {
      unresolved.push(problem);
      continue;
    }
    const i = Number(m[1]);
    if (m[2] === "fit_score" && products[i]) products[i].fit_score = { mean: 0.5, sd: 0.2, source: "default after model rejection" };
    else drop.add(i);
  }
  const kept = products.filter((_, i) => !drop.has(i));
  if (!kept.length) unresolved.push("no candidate product survived the model's checks");
  return { profile: { ...profile, candidate_products: kept.length ? kept : products }, unresolved };
}

export function timeToFirstDollar(t: Ticket, hoursPerWeek: number) {
  const buildDays = hoursPerWeek > 0 ? t.creator_hours / (hoursPerWeek / 7) : Infinity;
  const es = t.launch.expected_sales;
  let cum = 0;
  let launchDay: number | null = null;
  for (let i = 0; i < es.length; i++) {
    cum += es[i];
    if (cum >= FIRST_SALE_CUM) {
      launchDay = t.launch.days[i] ?? i + 1;
      break;
    }
  }
  const slow = launchDay === null;
  if (launchDay === null) {
    const last = es.length ? es[es.length - 1] : 0;
    launchDay = es.length + (FIRST_SALE_CUM - cum) / Math.max(last, 1e-6);
  }
  return { buildDays, launchDay, slow, days: buildDays + launchDay };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (p: number) => `${Math.round(p * 100)}%`;
const fmtDays = (d: number) => (d < 1 ? "under a day" : `${round1(d)} days`);

function bestQuote(profile: Profile, product: CandidateProduct): string | null {
  const interview = Object.values(profile.interview ?? {}).join("\n");
  const pool = [
    ...(profile.skills ?? []).map((s) => s.evidence_quote ?? ""),
    ...(profile.story?.evidence_quotes ?? []),
    ...Object.values(profile.factors ?? {}).flatMap((f) => (f as { quotes: string[] }).quotes),
    ...interview.split(/(?<=[.!?])\s+/),
  ].filter((q) => q.trim().length > 15 && (!interview || interview.includes(q)));
  if (!pool.length) return null;
  const target = new Set(`${product.name} ${product.topic ?? ""} ${product.thesis ?? ""}`.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const score = (q: string) => (q.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => target.has(w)).length;
  return [...pool].sort((a, b) => score(b) - score(a) || a.length - b.length)[0];
}

function whyFor(profile: Profile, product: CandidateProduct, t: Ticket, timing: ReturnType<typeof timeToFirstDollar>): string[] {
  const hpw = profile.constraints.hours_per_week;
  const launch = timing.slow
    ? `the first sale is slow: about ${Math.ceil(timing.launchDay)} days after launch`
    : `the model expects the first sale by launch day ${timing.launchDay}`;
  const why = [
    `About ${round1(t.creator_hours)} hours to make (${fmtDays(timing.buildDays)} at your ${hpw} hours a week), and ${launch}. ${pct(t.p_at_least_one_sale)} chance of at least one sale in 30 days.`,
  ];
  const drivers = [...t.drivers.steps].filter((s) => s.value > 1).sort((a, b) => b.value - a.value).slice(0, 2);
  for (const d of drivers) why.push(d.reason);
  const quote = bestQuote(profile, product);
  if (quote) {
    if (why.length === 3) why[2] = `${why[2]} You said: "${quote}"`;
    else why.push(`You said: "${quote}"`);
  }
  return why.slice(0, 3);
}

/** Generate candidates (unless the profile brings its own), run the model, auto-fix 400s. */
async function runCandidates(input: ProfileInput, opts: { candidates?: "generate" | "profile" }): Promise<{ profile: Profile; result: ModelResult }> {
  const pre = precheck(input);
  if (pre.length) throw new ProfileIncompleteError(pre, pre.map(questionFor));

  let candidates: CandidateProduct[];
  if (opts.candidates === "profile" && input.candidate_products?.length) candidates = input.candidate_products;
  else candidates = await scoreFit(input as Profile, await generateCandidates(input as Profile));

  let profile: Profile = ProfileSchema.parse({
    ...input,
    schema_version: 2,
    candidate_products: candidates,
    sources: {
      ...(input.sources ?? {}),
      ...(opts.candidates === "profile"
        ? {}
        : {
            candidate_products: "generated by FirstDollar",
            "candidate_products[].fit_score": "independent LLM ratings (list = samples)",
          }),
    },
  });

  for (let round = 0; round < MAX_FIX_ROUNDS; round++) {
    const run = await runModel(profile);
    if (run.ok) return { profile, result: run.result };
    if ("error" in run) throw new Error(run.error);
    const fixed = autoFix(profile, run.problems);
    if (fixed.unresolved.length) throw new ProfileIncompleteError(fixed.unresolved, fixed.unresolved.map(questionFor));
    profile = fixed.profile;
  }
  throw new Error("the model kept rejecting the profile after automatic fixes");
}

type Scored = { t: Ticket; timing: ReturnType<typeof timeToFirstDollar> };

function fillNote(t: Ticket): string {
  const reasons: string[] = [];
  if (!t.within_time_budget) reasons.push(t.budget_flag ? `over your weekly hours (${t.budget_flag.replace(/^over budget: /, "")})` : "over your weekly hours");
  if (t.p_at_least_one_sale < MIN_P_FIRST_SALE) reasons.push(`lower chance of a first sale (${pct(t.p_at_least_one_sale)})`);
  return reasons.join("; ");
}

/**
 * The model's 3 best products. Eligible = feasible, within the hours budget and ≥50% chance of a
 * first sale; kept in the model's own rank order. Short of 3, the best remaining real tickets (by
 * chance of a first sale) fill in with a plain-language note. Never pads with invented products.
 * bestPick is the model's #1 that fits the hours; fastestPick is the eligible pick with the fewest
 * days to a first dollar (ties by model rank), or null when that is the best pick itself.
 */
export async function recommendTop3(input: ProfileInput, opts: { candidates?: "generate" | "profile" } = {}): Promise<RecommendResult> {
  const { profile, result } = await runCandidates(input, opts);
  const hpw = profile.constraints.hours_per_week;
  const scored: Scored[] = result.tickets.filter((t) => t.feasible).map((t) => ({ t, timing: timeToFirstDollar(t, hpw) }));
  if (!scored.length) throw new Error("the model found no feasible product");

  const eligible = scored
    .filter((s) => s.t.within_time_budget && s.t.p_at_least_one_sale >= MIN_P_FIRST_SALE)
    .sort((a, b) => a.t.rank - b.t.rank);

  const picks: (Scored & { fill: boolean })[] = [];
  const add = (s: Scored, fill: boolean) => {
    if (picks.length >= 3 || picks.some((p) => p.t === s.t)) return;
    picks.push({ ...s, fill });
  };
  for (const s of eligible) add(s, false);
  const rest = scored.filter((s) => !picks.some((p) => p.t === s.t)).sort((a, b) => b.t.p_at_least_one_sale - a.t.p_at_least_one_sale);
  for (const s of rest) add(s, true);

  const toProduct = (s: Scored & { fill: boolean }, i: number): RecommendedProduct => {
    const product = profile.candidate_products.find((c) => c.name === s.t.name) ?? (s.t as unknown as CandidateProduct);
    return {
      rank: (i + 1) as 1 | 2 | 3,
      product,
      ticket: s.t,
      timeToFirstDollarDays: round1(s.timing.days),
      pFirstSale: s.t.p_at_least_one_sale,
      expectedRevenue30d: s.t.revenue.mean,
      creatorHours: s.t.creator_hours,
      why: whyFor(profile, product, s.t, s.timing),
      ...(s.timing.slow ? { slow: true } : {}),
      ...(s.fill ? { note: fillNote(s.t) } : {}),
    };
  };
  const products: RecommendedProduct[] = picks.map(toProduct);

  const best = [...scored].filter((s) => s.t.within_time_budget).sort((a, b) => a.t.rank - b.t.rank)[0];
  const bestPick = best ? (products.find((p) => p.ticket === best.t) ?? toProduct({ ...best, fill: best.t.p_at_least_one_sale < MIN_P_FIRST_SALE }, 0)) : null;
  const fastest = products
    .filter((p) => !p.note)
    .reduce<RecommendedProduct | null>((f, p) => (!f || p.timeToFirstDollarDays < f.timeToFirstDollarDays ? p : f), null);
  const fastestPick = fastest && fastest.ticket !== bestPick?.ticket ? fastest : null;

  const fills = picks.filter((p) => p.fill).length;
  let note: string | undefined;
  if (fills === picks.length) note = `None of your options reaches a 50% chance of a first sale within your ${result.hours_budget_30_days} hours this month. These have the best chance.`;
  else if (fills) note = `Only ${picks.length - fills} product${picks.length - fills === 1 ? "" : "s"} fully fit your hours with a 50% chance of a first sale; the rest are marked.`;
  if (picks.length < 3) note = `${note ? `${note} ` : ""}Only ${picks.length} option${picks.length === 1 ? "" : "s"} came out of the model.`;
  return { products, bestPick, fastestPick, modelResult: result, profile, ...(note ? { note } : {}) };
}

/** @deprecated thin wrapper over recommendTop3 (returns its #1). */
export async function recommendOne(input: ProfileInput, opts: { candidates?: "generate" | "profile" } = {}): Promise<Recommendation> {
  const r = await recommendTop3(input, opts);
  const top = r.products[0];
  const timing = timeToFirstDollar(top.ticket, r.profile.constraints.hours_per_week);
  return {
    product: top.product,
    ticket: top.ticket,
    timeToFirstDollarDays: top.timeToFirstDollarDays,
    buildDays: round1(timing.buildDays),
    launchDay: round1(timing.launchDay),
    slow: timing.slow,
    qualified: !top.note,
    why: top.why,
    note: top.note ?? r.note ?? null,
    alternatives: r.products.slice(1).map((p) => ({ name: p.product.name, timeToFirstDollarDays: p.timeToFirstDollarDays })),
    profile: r.profile,
    modelResult: r.modelResult,
  };
}
