// recommendOne: generate candidates, run the model, return ONE product: the quickest path to a first dollar.
import { runModel } from "../model";
import { type CandidateProduct, type ModelResult, type Profile, type ProfileInput, ProfileSchema, type Ticket } from "../types";
import { generateCandidates, scoreFit } from "./candidates";

export const FIRST_SALE_CUM = 0.69; // cumulative expected sales giving ≈50% chance of ≥1 sale (1 - e^-0.69)
export const MIN_P_FIRST_SALE = 0.5;
const MAX_FIX_ROUNDS = 3;

export type { ProfileInput } from "../types";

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
  if (!(a?.avg_views_per_post && a.avg_views_per_post > 0) && usablePosts < 10) {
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

export async function recommendOne(
  input: ProfileInput,
  opts: { candidates?: "generate" | "profile" } = {},
): Promise<Recommendation> {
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

  let result: ModelResult | null = null;
  for (let round = 0; round < MAX_FIX_ROUNDS && !result; round++) {
    const run = await runModel(profile);
    if (run.ok) result = run.result;
    else if ("error" in run) throw new Error(run.error);
    else {
      const fixed = autoFix(profile, run.problems);
      if (fixed.unresolved.length) throw new ProfileIncompleteError(fixed.unresolved, fixed.unresolved.map(questionFor));
      profile = fixed.profile;
    }
  }
  if (!result) throw new Error("the model kept rejecting the profile after automatic fixes");

  const hpw = profile.constraints.hours_per_week;
  const scored = result.tickets
    .filter((t) => t.feasible)
    .map((t) => ({ t, timing: timeToFirstDollar(t, hpw) }));
  const eligible = scored.filter((s) => s.t.within_time_budget);
  const qualified = eligible.filter((s) => s.t.p_at_least_one_sale >= MIN_P_FIRST_SALE);

  let pick: (typeof scored)[number] | undefined;
  let note: string | null = null;
  if (qualified.length) {
    pick = [...qualified].sort((a, b) => a.timing.days - b.timing.days || b.t.p_at_least_one_sale - a.t.p_at_least_one_sale)[0];
  } else if (eligible.length) {
    pick = [...eligible].sort((a, b) => b.t.p_at_least_one_sale - a.t.p_at_least_one_sale)[0];
    note = `No product reaches a 50% chance of a first sale in 30 days. This one has the best chance: ${pct(pick.t.p_at_least_one_sale)}.`;
  } else if (scored.length) {
    pick = [...scored].sort((a, b) => b.t.p_at_least_one_sale - a.t.p_at_least_one_sale)[0];
    note = `Nothing fits your ${result.hours_budget_30_days} hours this month. This one has the best chance, but ${pick.t.budget_flag ?? "it is over budget"}.`;
  }
  if (!pick) throw new Error("the model found no feasible product");

  const product = profile.candidate_products.find((c) => c.name === pick!.t.name) ?? (pick.t as unknown as CandidateProduct);
  const alternatives = eligible
    .filter((s) => s !== pick)
    .sort((a, b) => a.timing.days - b.timing.days)
    .slice(0, 3)
    .map((s) => ({ name: s.t.name, timeToFirstDollarDays: round1(s.timing.days) }));

  return {
    product,
    ticket: pick.t,
    timeToFirstDollarDays: round1(pick.timing.days),
    buildDays: round1(pick.timing.buildDays),
    launchDay: round1(pick.timing.launchDay),
    slow: pick.timing.slow,
    qualified: pick.t.p_at_least_one_sale >= MIN_P_FIRST_SALE && pick.t.within_time_budget,
    why: whyFor(profile, product, pick.t, pick.timing),
    note,
    alternatives,
    profile,
    modelResult: result,
  };
}
