// npm run check -w ai
// Needs the model API (model branch: .venv/bin/python -m api.server --port 8787).
// (a) canned Marcus interview -> profile -> /run with no 400
// (b) every quote in the profile is verbatim in profile.interview
// (c) recommendOne returns exactly one product with timeToFirstDollarDays and reasons
// (d) same inputs -> same output (LLM cache + seed 42)
// (e) works with no platform audience data (manual numbers from the chat)
// (f) questionnaire: <= 4 questions, consent required, first names only
// (g) recommendTop3 on the Marcus fixture: exactly 3, in the model's rank order, deterministic; bestPick is the model's
//     #1 that fits; on Marcus's own candidates best = Banker Program, fastest = Meal Prep; fastestPick null at 2 h/week
// (h) voice: agent.config.json tools == client tool handlers; voice:sync --dry-run bodies are well formed
// (i) voice: scripted voice-free run through the tool handlers builds a profile /run accepts, then 3 picks
// (j) voice: quote verification catches a doctored quote
// (k) voice: resume restores the right step; no-consent Instagram is refused
import assert from "node:assert/strict";
import { audienceTurn, extractResponse, startAudience } from "../src/ask";
import { type InterviewState, buildProfile, interviewTurn, startInterview } from "../src/interview";
import { corpusOf } from "../src/interview/quotes";
import { LLM_BACKEND, llmAvailable } from "../src/llm";
import { isError } from "../src/http";
import { runModel } from "../src/model";
import { type RecommendResult, recommendOne, recommendTop3 } from "../src/recommend";
import { useDeterministicRuntime } from "../src/runtime";
import { FACTOR_KEYS, type Profile, type ProfileInput } from "../src/types";
import { agentBody, loadConfig, toolBody } from "../voice/agent/sync";
import { quoteFailures } from "../voice/extract";
import { voiceRecommendRoute, voiceStateLoadRoute, voiceStateSaveRoute, voiceStepRoute, voiceUploadRoute } from "../voice/server";
import { type VoiceOnboardingState, addTurn, newVoiceState, resumeLine } from "../voice/state";
import { TOOL_NAMES, createVoiceTools } from "../voice/tools";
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

await test("(g) recommendTop3: exactly 3, model order, best and fastest picks, deterministic (Marcus fixture, seed 42)", async () => {
  const example = await fetchExample();
  const strip = (r: RecommendResult) => JSON.stringify(r);
  const a = await recommendTop3(example);
  const b = await recommendTop3(example);
  assert.equal(a.products.length, 3, `got ${a.products.length} products`);
  assert.deepEqual(a.products.map((p) => p.rank), [1, 2, 3]);
  const qualified = a.products.filter((p) => !p.note);
  for (let i = 1; i < qualified.length; i++) {
    const [x, y] = [qualified[i - 1], qualified[i]];
    assert.ok(x.ticket.rank < y.ticket.rank, `not in model order: ${x.product.name} (#${x.ticket.rank}) before ${y.product.name} (#${y.ticket.rank})`);
  }
  for (const p of qualified) assert.ok(p.pFirstSale >= 0.5 && p.ticket.within_time_budget && p.ticket.feasible, `${p.product.name} not eligible`);
  const firstFill = a.products.findIndex((p) => p.note);
  if (firstFill >= 0) assert.ok(a.products.slice(firstFill).every((p) => p.note), "fills must come after qualified picks");
  for (const p of a.products) {
    assert.ok(Number.isFinite(p.timeToFirstDollarDays) && p.timeToFirstDollarDays > 0, `${p.product.name}: no timeToFirstDollarDays`);
    assert.ok(p.why.length >= 2 && p.why.length <= 3, `${p.product.name}: ${p.why.length} reasons`);
    assert.ok(a.modelResult.tickets.some((t) => t.name === p.product.name), `${p.product.name} is not a model ticket`);
  }

  // bestPick: the model's #1 among the tickets that fit the hours.
  const fits = a.modelResult.tickets.filter((t) => t.feasible && t.within_time_budget).sort((x, y) => x.rank - y.rank);
  assert.equal(a.bestPick?.product.name, fits[0]?.name, "bestPick is not the model's #1 that fits the hours");
  const fastest = a.fastestPick ?? a.bestPick!;
  for (const p of qualified) assert.ok(p.timeToFirstDollarDays >= fastest.timeToFirstDollarDays, `${p.product.name} is faster than the fastest pick`);
  if (a.fastestPick) assert.notEqual(a.fastestPick.product.name, a.bestPick?.product.name, "fastestPick repeats bestPick");

  assert.equal(strip(a), strip(b), "not deterministic");
  assert.equal(a.modelResult.seed, 42);

  // Marcus's own candidates (the platform demo path): the named best and fastest picks.
  const own = await recommendTop3(example, { candidates: "profile" });
  assert.equal(own.bestPick?.product.name, "The 4-Hour Banker Program");
  assert.equal(own.fastestPick?.product.name, "45-Minute Family Meal Prep system");
  assert.ok(own.fastestPick!.timeToFirstDollarDays < own.bestPick!.timeToFirstDollarDays, "fastestPick is not faster than bestPick");

  // Synthetic case: at 2 hours a week the Banker Program no longer fits, so the model's #1 that fits
  // (Meal Prep) is also the fastest pick, and fastestPick must be null.
  const tight = await recommendTop3({ ...example, constraints: { ...example.constraints, hours_per_week: 2 } }, { candidates: "profile" });
  assert.equal(tight.bestPick?.product.name, "45-Minute Family Meal Prep system", `2 h/week bestPick: ${tight.bestPick?.product.name}`);
  assert.equal(tight.fastestPick, null, `2 h/week fastestPick should be null, got ${tight.fastestPick?.product.name}`);

  console.log(`       ${a.products.map((p) => `#${p.rank} "${p.product.name}" ${p.timeToFirstDollarDays}d ${Math.round(p.pFirstSale * 100)}%`).join(" | ")}`);
  console.log(`       own candidates: best "${own.bestPick?.product.name}", fastest "${own.fastestPick?.product.name}"; at 2 h/week best "${tight.bestPick?.product.name}", fastest null`);
});

// ---------- voice ----------

await test("(h) voice config matches the client tools; sync bodies well formed", async () => {
  const cfg = loadConfig();
  const tools = createVoiceTools({ get: () => newVoiceState("x", "2026-12-05T12:00:00.000Z"), set: () => {}, post: async () => ({}), openUpload: async () => null, contextual: () => {} });
  assert.deepEqual([...TOOL_NAMES].sort(), Object.keys(tools).sort(), "tool names differ between agent.config.json and tools.ts");
  for (const t of cfg.tools) {
    const body = toolBody(t);
    assert.equal(body.tool_config.type, "client");
    assert.ok(t.response_timeout_secs === -1 || (t.response_timeout_secs >= 1 && t.response_timeout_secs <= 120), `${t.name}: timeout out of range`);
    for (const r of t.parameters.required) assert.ok(r in t.parameters.properties, `${t.name}: required ${r} not in properties`);
  }
  const agent = agentBody(cfg, ["a"]);
  assert.equal(agent.conversation_config.agent.first_message, "{{opening}}");
  assert.ok(cfg.dynamic_variable_placeholders.opening?.includes("FirstDollar"), "opening placeholder");
  assert.ok(cfg.client_events.includes("client_tool_call"));
});

async function scriptedVoiceRun() {
  useDeterministicRuntime();
  const example = await fetchExample();
  const answers = cannedAnswers(example);
  let clock = Date.parse("2026-12-05T12:00:00.000Z");
  const now = () => new Date((clock += 1000)).toISOString();
  let state: VoiceOnboardingState = newVoiceState("check-voice", now());
  const contextual: string[] = [];
  const handoffs: string[] = [];
  const routes: Record<string, (b: any) => Promise<any>> = {
    "/api/voice/step": voiceStepRoute,
    "/api/voice/recommend": voiceRecommendRoute,
    "/api/voice/upload": voiceUploadRoute,
    "/api/audience/instagram": async (b) => (b.consent ? { audience: platformAudience(example), sources: { "audience.followers": "apify instagram profile scraper, 2026-12-05", "audience.posts": "apify instagram posts scraper, 2026-12-05" } } : { error: "consent required" }),
  };
  const tools = createVoiceTools({
    get: () => state,
    set: (s) => (state = s),
    post: (url, body) => routes[url](body),
    openUpload: async () => null,
    contextual: (t) => contextual.push(t),
    onHandoff: (target) => handoffs.push(target),
    now,
  });
  const say = (text: string) => (state = addTurn(state, "user", text, now()));
  const agent = (text: string) => (state = addTurn(state, "agent", text, now()));

  agent("Hey there, I'm FirstDollar. Ready?");
  say("Yeah, I'm Marcus.");
  await tools.update_field({ path: "creator.name", value: "Marcus Reid", source: "voice interview" });
  for (const key of ["life_story", "work", "skills", "what_people_ask_me", "challenges", "credibility", "goal"] as const) {
    agent(`Tell me about your ${key.replace(/_/g, " ")}.`);
    say(answers[key]);
    assert.equal(await tools.save_answer({ key, text: `summary of ${key}` }), "Saved.");
  }
  agent("How many hours a week can you put in?");
  say("4 hours a week, early mornings.");
  await tools.save_answer({ key: "hours_per_week", text: "4 hours" });
  await tools.update_field({ path: "constraints.hours_per_week", value: "4", source: "voice interview" });
  agent("Open to one-on-one calls?");
  say("No calls, I don't have the hours.");
  await tools.save_answer({ key: "calls", text: "no calls" });
  await tools.update_field({ path: "constraints.calls", value: "false", source: "voice interview" });

  const toPeople = await tools.set_step({ step: "people" });
  assert.equal(state.step, "people", `set_step people: ${toPeople}`);
  assert.match(toPeople, /strongest factor/i, "no quick win after step 1");

  agent("What's your Instagram handle, and can I look at your public stats?");
  say("It's marcusreid, and yes, go ahead. Instagram only, I post 3 times a week.");
  await tools.save_answer({ key: "platforms", text: "instagram, 3x a week" });
  assert.match(await tools.connect_instagram({ handle: "marcusreid", consent: false }), /consent/i);
  assert.match(await tools.connect_instagram({ handle: "@marcusreid", consent: true }), /14200 followers/);
  agent("How many people could you message directly, and what share of your audience knows you personally?");
  say(answers.network);
  await tools.save_answer({ key: "network", text: "60 people, 18%" });
  await tools.update_field({ path: "warm_network.reachable_contacts", value: "60", source: "voice interview" });
  await tools.update_field({ path: "warm_network.known_personally_share", value: "18%", source: "voice interview" });
  assert.match(await tools.share_questionnaire({}), /\/ask\/check-voice/);

  const toProduct = await tools.set_step({ step: "product" });
  assert.equal(state.step, "product", `set_step product refused: ${toProduct}`);
  assert.match(toProduct, /people see each post/);

  const spoken = await tools.run_recommendations({});
  assert.equal(state.picks?.length, 3, `run_recommendations: ${spoken.slice(0, 200)}`);
  assert.match(spoken, /One: .*Two: .*Three: /s);
  assert.equal(await tools.show_card({ type: "pick", data: '{"rank": 2}' }), "Showing it.");
  assert.match(await tools.choose_product({ rank: 1 }), /Locked in/);
  assert.equal(state.step, "build");
  agent("Who exactly is it for?");
  say("Bankers and consultants who work 70 hour weeks and still want to lift.");
  await tools.update_field({ path: "build.audience", value: "Bankers and consultants on 70 hour weeks", source: "voice interview" });
  await tools.update_field({ path: "build.key_ideas", value: '["3 lifts only", "train before work", "deload on deal weeks"]', source: "voice interview" });
  await tools.update_field({ path: "build.best_story", value: "Trained through a 90-hour deal week", source: "voice interview" });
  await tools.set_step({ step: "launch" });
  assert.deepEqual(handoffs, ["editor"]);
  await tools.update_field({ path: "launch.start_day", value: "Monday", source: "voice interview" });
  await tools.update_field({ path: "launch.platforms", value: "instagram", source: "voice interview" });
  await tools.update_field({ path: "launch.warm_contacts", value: "gym friends, colleagues", source: "voice interview" });
  await tools.show_card({ type: "launch" });
  assert.deepEqual(handoffs, ["editor", "launch_plan"]);
  return { state, contextual };
}

let voice: Awaited<ReturnType<typeof scriptedVoiceRun>> | null = null;

await test("(i) voice: scripted run through the tool handlers -> profile /run accepts -> 3 picks", async () => {
  voice = await scriptedVoiceRun();
  const { state, contextual } = voice;
  assert.ok(state.profile, "no profile built");
  const direct = await runModel({ ...state.profile, candidate_products: [{ name: "probe", type: "download", fit_score: 0.5 }] } as Profile);
  assert.ok(direct.ok, `POST /run rejected the voice profile: ${JSON.stringify(direct)}`);
  assert.equal(state.profile.constraints.hours_per_week, 4);
  assert.equal(state.profile.constraints.calls, false);
  assert.deepEqual(state.profile.warm_network && [state.profile.warm_network.reachable_contacts, state.profile.warm_network.known_personally_share], [60, 0.18]);
  assert.ok(state.profile.sources?.interview?.startsWith("voice interview"), "sources.interview");
  assert.ok(contextual.length >= 20 && contextual.every((c) => c.startsWith("[context, do not read aloud]")), "contextual updates missing");
  console.log(`       picks: ${state.picks!.map((p) => `#${p.rank} ${p.name} (${p.timeToFirstDollarDays}d)`).join(" | ")}`);
});

await test("(j) voice: every quote verbatim; a doctored quote is caught", async () => {
  assert.ok(voice?.state.profile, "needs (i)");
  const p = voice.state.profile;
  assert.deepEqual(quoteFailures(p), [], "real profile has non-verbatim quotes");
  const doctored = structuredClone(p);
  doctored.skills = [{ name: "Dealmaking", evidence_quote: "I closed forty deals last year and trained every single day." }, ...(doctored.skills ?? [])];
  assert.equal(quoteFailures(doctored).length, 1, "doctored quote not caught");
});

await test("(k) voice: resume restores the right step", async () => {
  assert.ok(voice, "needs (i)");
  const s = { ...voice.state, step: "people" as const, sessionId: "check-resume" };
  const saved = await voiceStateSaveRoute({ state: s });
  assert.ok(!isError(saved), JSON.stringify(saved));
  const loaded = await voiceStateLoadRoute("check-resume");
  assert.ok(!isError(loaded) && loaded.state, "not loaded");
  assert.equal(loaded.state.step, "people");
  assert.match(resumeLine(loaded.state) ?? "", /we were on your audience/i);
});

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
