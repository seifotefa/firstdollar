// npm run check -w ai
// Needs the model API (model branch: .venv/bin/python -m api.server --port 8787).
// (a) canned Marcus interview -> profile -> /run with no 400
// (b) every quote in the profile is verbatim in profile.interview
// (c) recommendOne returns exactly one product with timeToFirstDollarDays and reasons
// (d) same inputs -> same output (LLM cache + seed 42)
// (e) works with no platform audience data (manual numbers from the chat)
// (f) questionnaire: <= 4 questions, consent required, first names only
// (g) recommendTop3 on the Marcus fixture: exactly 3, sorted by time to first dollar, diverse, deterministic
import assert from "node:assert/strict";
import { audienceTurn, extractResponse, startAudience } from "../src/ask";
import { type InterviewState, buildProfile, interviewTurn, startInterview } from "../src/interview";
import { corpusOf } from "../src/interview/quotes";
import { LLM_BACKEND, llmAvailable } from "../src/llm";
import { runModel } from "../src/model";
import { type RecommendResult, recommendOne, recommendTop3 } from "../src/recommend";
import { useDeterministicRuntime } from "../src/runtime";
import { FACTOR_KEYS, type Profile, type ProfileInput } from "../src/types";
import { cannedAnswers, fetchExample, platformAudience } from "./marcus";

let failures = 0;
async function test(name: string, fn: () => Promise<void>): Promise<void> {
  const t0 = Date.now();
  try {
    await fn();
    console.log(`  ok   ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (err) {
    failures++;
    console.log(`  FAIL ${name}\n       ${(err as Error).message.split("\n").join("\n       ")}`);
  }
}

async function interview(answers: Record<string, string>, audienceKnown: boolean): Promise<InterviewState> {
  let s = startInterview({ audienceKnown });
  for (let i = 0; i < 40 && !s.done; i++) {
    const key = s.current!;
    const msg = s.answers[key] ? "That's about it." : answers[key];
    s = (await interviewTurn(s, msg)).state;
  }
  assert.ok(s.done, "interview did not finish within 40 turns");
  return s;
}

function quotesIn(p: ProfileInput): string[] {
  return [
    ...(p.skills ?? []).map((s) => s.evidence_quote ?? "").filter(Boolean),
    ...(p.story?.evidence_quotes ?? []),
    ...FACTOR_KEYS.flatMap((k) => p.factors?.[k]?.quotes ?? []),
  ];
}

async function fullRun() {
  useDeterministicRuntime();
  const example = await fetchExample();
  const answers = cannedAnswers(example);
  const state = await interview(answers, true);
  const profile = await buildProfile(state, { audience: platformAudience(example), creator: { name: "Marcus Reid" } });
  const rec = await recommendOne(profile);
  return { state, profile, rec };
}

console.log(`FirstDollar checks (LLM backend: ${LLM_BACKEND}${llmAvailable() ? "" : ", unavailable: deterministic fallbacks"})`);

let first: Awaited<ReturnType<typeof fullRun>> | null = null;

await test("(a) canned interview builds a profile the model accepts", async () => {
  first = await fullRun();
  const { profile, rec } = first;
  for (const k of ["life_story", "work", "skills", "what_people_ask_me", "challenges", "platforms", "credibility", "goal"]) {
    assert.ok(profile.interview?.[k], `interview.${k} missing`);
  }
  assert.equal(profile.constraints.hours_per_week, 4, "hours_per_week");
  assert.equal(profile.constraints.calls, false, "calls");
  const direct = await runModel(rec.profile as Profile);
  assert.ok(direct.ok, `POST /run failed: ${JSON.stringify(direct)}`);
  assert.ok(profile.sources && Object.keys(profile.sources).length >= 8, "sources{} not filled");
});

await test("(b) every quote is verbatim in profile.interview", async () => {
  assert.ok(first, "needs (a)");
  const corpus = corpusOf(first.profile.interview ?? {});
  const quotes = quotesIn(first.profile);
  for (const q of quotes) assert.ok(corpus.includes(q), `not verbatim: "${q}"`);
  const modelQuoteWarnings = first.rec.modelResult.warnings.filter((w) => /quote|verbatim/i.test(w));
  assert.deepEqual(modelQuoteWarnings, [], "the model flagged quotes");
  if (first.profile.factors) for (const k of FACTOR_KEYS) assert.ok(first.profile.factors[k].quotes.length >= 1, `${k} has no quote`);
});

await test("(c) recommendOne returns one product with time to first dollar and reasons", async () => {
  assert.ok(first, "needs (a)");
  const r = first.rec;
  assert.ok(r.product?.name && r.ticket.name === r.product.name, "product/ticket mismatch");
  assert.ok(Number.isFinite(r.timeToFirstDollarDays) && r.timeToFirstDollarDays > 0, "timeToFirstDollarDays");
  assert.ok(r.why.length >= 1 && r.why.length <= 3, "why[] length");
  assert.ok(!r.alternatives.some((a) => a.name === r.product.name), "pick repeated in alternatives");
  console.log(`       pick: "${r.product.name}" ${r.timeToFirstDollarDays} days, p(sale) ${Math.round(r.ticket.p_at_least_one_sale * 100)}%`);
});

await test("(d) same inputs give the same output", async () => {
  assert.ok(first, "needs (a)");
  const second = await fullRun();
  assert.equal(JSON.stringify(second.profile), JSON.stringify(first.profile), "profile differs");
  assert.equal(JSON.stringify(second.rec), JSON.stringify(first.rec), "recommendation differs");
});

await test("(e) works without platform audience data (manual numbers in chat)", async () => {
  useDeterministicRuntime();
  const answers = cannedAnswers(await fetchExample());
  const state = await interview(answers, false);
  assert.ok(state.answers.audience, "views question was not asked");
  const profile = await buildProfile(state, { creator: { name: "Marcus Reid" } });
  assert.equal(profile.audience.followers, 14200, "followers from chat");
  assert.equal(profile.audience.avg_views_per_post, 9000, "avg views from chat");
  const rec = await recommendOne(profile);
  assert.ok(rec.product.name, "no product");
});

await test("(f) questionnaire: <= 4 questions, consent required, first names only", async () => {
  assert.ok(first, "needs (a)");
  const p = first.profile;
  for (const rel of ["follower", "buyer", "friend"] as const) {
    let s = startAudience(p, rel, { creatorId: "marcus" });
    const replies = ["Finding time to train during deal weeks.", "Maybe $25 for a plan.", "Never found one built for 80-hour weeks.", "Jordan Smith, sam@example.com and Priya"];
    for (const a of replies) {
      const r = await audienceTurn(p, s, a);
      s = r.session;
      if (!r.nextQuestion) break;
    }
    const asked = s.turns.filter((t) => t.role === "assistant").length;
    assert.ok(asked <= 4, `${rel}: ${asked} questions`);
    assert.equal(await extractResponse(p, s, false), null, `${rel}: no-consent must be null`);
    const resp = await extractResponse(p, s, true);
    assert.ok(resp && resp.consent && resp.wantsHelpWith, `${rel}: no response`);
    for (const n of resp.canIntroduce ?? []) assert.ok(/^[\p{L}'-]+$/u.test(n), `${rel}: not a first name: ${n}`);
  }
});

await test("(g) recommendTop3: exactly 3, sorted, diverse, deterministic (Marcus fixture, seed 42)", async () => {
  const example = await fetchExample();
  const strip = (r: RecommendResult) => JSON.stringify(r);
  const a = await recommendTop3(example);
  const b = await recommendTop3(example);
  assert.equal(a.products.length, 3, `got ${a.products.length} products`);
  assert.deepEqual(a.products.map((p) => p.rank), [1, 2, 3]);
  const qualified = a.products.filter((p) => !p.note);
  for (let i = 1; i < qualified.length; i++) {
    const [x, y] = [qualified[i - 1], qualified[i]];
    assert.ok(
      x.timeToFirstDollarDays < y.timeToFirstDollarDays || (x.timeToFirstDollarDays === y.timeToFirstDollarDays && x.pFirstSale >= y.pFirstSale),
      `not sorted: ${x.product.name} before ${y.product.name}`,
    );
  }
  for (const p of qualified) assert.ok(p.pFirstSale >= 0.5 && p.ticket.within_time_budget && p.ticket.feasible, `${p.product.name} not eligible`);
  const firstFill = a.products.findIndex((p) => p.note);
  if (firstFill >= 0) assert.ok(a.products.slice(firstFill).every((p) => p.note), "fills must come after qualified picks");
  const kinds = a.products.map((p) => `${p.ticket.type}|${p.ticket.target_segment ?? "all segments"}`);
  assert.equal(new Set(kinds).size, kinds.length, `duplicate type+segment: ${kinds.join(", ")}`);
  for (const p of a.products) {
    assert.ok(p.why.length >= 2 && p.why.length <= 3, `${p.product.name}: ${p.why.length} reasons`);
    assert.ok(a.modelResult.tickets.some((t) => t.name === p.product.name), `${p.product.name} is not a model ticket`);
  }
  assert.equal(strip(a), strip(b), "not deterministic");
  assert.equal(a.modelResult.seed, 42);
  console.log(`       ${a.products.map((p) => `#${p.rank} "${p.product.name}" ${p.timeToFirstDollarDays}d ${Math.round(p.pFirstSale * 100)}%`).join(" | ")}`);
});

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
