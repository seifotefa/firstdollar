// Checks for toModel.ts and demo.ts (the platform has no test runner).
// Run from the repo root: node platform/lib/track/toModel.check.mjs
// Node strips the TypeScript types; the hook below resolves "@/..." and
// extensionless imports so toModel.ts can use cleanObserved (lib/ask/form.ts).

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../../", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    let url = null;
    if (spec.startsWith("@/")) url = new URL(spec.slice(2), ROOT);
    else if (spec.startsWith(".") && ctx.parentURL && !/\.[cm]?[jt]s$/.test(spec)) url = new URL(spec, ctx.parentURL);
    if (url && !existsSync(fileURLToPath(url)) && existsSync(fileURLToPath(url) + ".ts")) return next(url.href + ".ts", ctx);
    return next(url ? url.href : spec, ctx);
  },
});

const { applyToModel, plannedDms, toModel } = await import("./toModel.ts");
const { DEMO_SCENARIOS, scenarioDays, scenariosFrom, spread, weekForecast } = await import("./demo.ts");

const empty = () => ({ days: Array.from({ length: 7 }, () => ({ views: null, sales: null })) });
const tasks = [
  { id: "d1", day: 1, kind: "dm", title: "", who: "0 close contacts", copy: "", done: false },
  { id: "d3", day: 3, kind: "dm", title: "", who: "60 contacts", copy: "", done: false },
  { id: "p1", day: 1, kind: "post", title: "", who: "2,140 followers", copy: "", done: true },
];
const product = { name: "The 4-Hour Banker Program", price: 39 };
const base = (over = {}) => ({ track: empty(), hops: null, product, reachable: 60, plannedDms: plannedDms(tasks), ...over });
const week = (views, sales) => {
  const t = empty();
  t.days[0] = { views, sales };
  return t;
};
let n = 0;
const check = (name, fn) => {
  fn();
  n += 1;
  console.log("ok", name);
};

check("planned messages are read from the plan", () => assert.equal(plannedDms(tasks), 60));

check("nothing entered: no launch_results; referral on with the people the plan messages", () => {
  const f = toModel(base());
  assert.equal(f.launch_results, null);
  assert.deepEqual(f.referral, { enabled: true, opted_in_contacts: 60 });
  assert.equal(f.referral_observed, null);
});

check("days, views and sales are summed up to the last day entered; no hop table, no warm fields", () => {
  const t = empty();
  t.days[0] = { views: 20000, sales: 4 };
  t.days[2] = { views: 5000, sales: null };
  assert.deepEqual(toModel(base({ track: t })).launch_results, [{ product: product.name, days: 3, views: 25000, sales: 4, price: 39 }]);
});

check("hop 1 gives warm_sent and warm_sales; later hops' buyers leave the per-view sales", () => {
  const hops = DEMO_SCENARIOS[0].hops;
  const f = toModel(base({ track: week(52378, 15), hops }));
  assert.deepEqual(f.launch_results[0], { product: product.name, days: 1, views: 52378, sales: 14, price: 39, warm_sent: 60, warm_sales: 3 });
  assert.deepEqual(f.referral_observed, hops);
  assert.deepEqual(f.notes, []);
});

check("the hop rules are Seif's cleanObserved: buyers without Opened count as 0, with a note", () => {
  const f = toModel(base({ track: week(1000, 5), hops: [{ hop: 1, sent: 20, opened: 0, bought: 2, reshared: 0 }] }));
  assert.equal(f.launch_results[0].warm_sales, 0);
  assert.equal(f.referral_observed[0].bought, 0);
  assert.match(f.notes[0], /Opened/);
});

check("a later hop without hop 1 is left out, with a note", () => {
  const f = toModel(base({ hops: [{ hop: 1, sent: 0, opened: 0, bought: 0, reshared: 0 }, { hop: 2, sent: 4, opened: 2, bought: 1, reshared: 0 }] }));
  assert.equal(f.referral_observed, null);
  assert.match(f.notes[0], /Hop 2/);
});

check("more buyers through people than sales: a note, and warm_sales capped by sales", () => {
  const f = toModel(base({ track: week(1000, 1), hops: [{ hop: 1, sent: 20, opened: 10, bought: 3, reshared: 0 }] }));
  assert.equal(f.launch_results[0].warm_sales, 1);
  assert.match(f.notes[0], /more than your total sales/);
});

check("warm_sent is capped at reachable contacts; opted-in follows hop 1 when it is larger", () => {
  const f = toModel(base({ track: week(1000, 0), hops: [{ hop: 1, sent: 80, opened: 10, bought: 0, reshared: 0 }], reachable: 70 }));
  assert.equal(f.launch_results[0].warm_sent, 70);
  assert.equal(f.referral.opted_in_contacts, 70);
});

check("no views: no launch_results, with a note", () => {
  const f = toModel(base({ track: week(0, 1) }));
  assert.equal(f.launch_results, null);
  assert.match(f.notes[0], /views/);
});

check("no warm network: no warm fields and no referral", () => {
  const f = toModel(base({ track: week(1000, 1), hops: DEMO_SCENARIOS[0].hops, reachable: null }));
  assert.equal("warm_sent" in f.launch_results[0], false);
  assert.equal(f.referral, null);
});

check("applyToModel adds referral only to a warm network without one", () => {
  const f = toModel(base({ track: week(1000, 1), hops: DEMO_SCENARIOS[1].hops }));
  const out = applyToModel({ warm_network: { reachable_contacts: 60, known_personally_share: 0.2 } }, f);
  assert.equal(out.launch_results.length, 1);
  assert.deepEqual(out.warm_network.referral, { enabled: true, opted_in_contacts: 60 });
  assert.equal(out.warm_network.referral_observed.length, 2);
  const own = { referral: { enabled: true, opted_in_contacts: 12 }, referral_observed: [{ hop: 1, sent: 12, opened: 3, bought: 0, reshared: 0 }] };
  assert.deepEqual(applyToModel({ warm_network: { reachable_contacts: 60, ...own } }, f).warm_network.referral, own.referral);
  assert.equal("warm_network" in applyToModel({}, f), false);
});

check("the demo spread follows the curve and adds up exactly", () => {
  const curve = [5.9528, 2.2323, 1.4882, 1.4882, 1.3394, 1.1906, 1.1906];
  const views = spread(52378, curve);
  assert.equal(views.reduce((a, b) => a + b, 0), 52378);
  assert.ok(views[0] > views[1] && views[1] > views[6]);
  const [good, flop] = DEMO_SCENARIOS.map((s) => scenarioDays(s, curve));
  assert.equal(good.reduce((a, d) => a + d.sales, 0), 15);
  assert.deepEqual(good, scenarioDays(DEMO_SCENARIOS[0], curve));
  assert.ok(flop.every((d) => d.sales === 0));
});

// Seif's best pick as the model returns it (seed 42): the numbers the derived weeks start from.
const seifTicket = {
  name: "The Hackathon Playbook",
  price: 19,
  channels: { promo_impressions: 64060.6, social_expected_sales: 31.5379, warm_expected_sales: 3.5931, warm_share: 0.1023 },
  outreach_expected_sales: 3.5911,
  launch: { days: [1, 2, 3, 4, 5, 6, 7], expected_sales: [14.052, 5.27, 3.513, 3.513, 3.162, 2.811, 2.811], cart_close_day: null },
  drivers: { final_rate: 0.0004691204107681032 },
};

check("derived weeks follow the forecast: views as forecast, 1.1x the per-view sales, contact sales as forecast", () => {
  const f = weekForecast(seifTicket, 50);
  assert.equal(f.views, 64061);
  const [good, flop] = scenariosFrom(f);
  // 1.1 x 64,061 x rate = 33.06 from views, 4 from contacts, 1 through a friend.
  assert.equal(good.sales, 33 + 4 + 1);
  assert.deepEqual(good.hops.map((h) => [h.sent, h.opened, h.bought, h.reshared]), [[50, 32, 4, 4], [8, 6, 1, 0]]);
  assert.equal(flop.views, good.views);
  assert.equal(flop.sales, 0);
  assert.ok(flop.hops.every((h) => h.bought === 0));
});

check("derived weeks never send more than the creator can message, and raise no notes", () => {
  for (const reach of [0, 1, 3, 12, 50, 400]) {
    for (const s of scenariosFrom(weekForecast(seifTicket, reach))) {
      // Hop 1 is the creator's own messages: exactly the people they can message, none without a warm network.
      assert.equal(s.hops[0]?.sent ?? 0, reach);
      const f = toModel(base({ track: { days: scenarioDays(s, seifTicket.launch.expected_sales) }, hops: s.hops, reachable: reach || null }));
      assert.deepEqual(f.notes, [], `${s.id} at reach ${reach}`);
    }
  }
});

check("no promo views in the forecast: no derived weeks", () => {
  assert.equal(weekForecast({ ...seifTicket, channels: undefined, reach: undefined }, 50), null);
});

check("Marcus's fixed weeks are unchanged", () => {
  assert.deepEqual(
    DEMO_SCENARIOS.map((s) => [s.views, s.sales, s.hops.map((h) => [h.hop, h.sent, h.opened, h.bought, h.reshared])]),
    [
      [52378, 15, [[1, 60, 38, 3, 5], [2, 10, 7, 1, 0]]],
      [52378, 0, [[1, 60, 24, 0, 1], [2, 2, 1, 0, 0]]],
    ],
  );
});

console.log(`${n} checks passed`);
