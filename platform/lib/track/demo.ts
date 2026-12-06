/**
 * "Play launch week" (demo mode only): Marcus's fictional launch numbers,
 * spread over the seven days by the shape of the model's own launch curve.
 * Deterministic: the same curve always gives the same days.
 */

import type { ReferralHop } from "@/lib/ask/form";
import type { TrackDay } from "./types";

export type DemoScenario = {
  id: "good" | "flop";
  label: string;
  /** Promo views over the week. */
  views: number;
  /** Every sale, including those through Marcus's people. */
  sales: number;
  /** Seif's hop table, filled in at the end of the week. */
  hops: ReferralHop[];
};

/**
 * Good week: 11 sales from the posts' 52,378 views (what the model expected
 * for those views), 3 from Marcus's own messages to his 60 contacts (it
 * expected about 3.5) and 1 through a friend: 15 in all.
 * Flop: the same views and messages, no sales.
 */
export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "good",
    label: "Good week",
    views: 52_378,
    sales: 15,
    hops: [
      { hop: 1, sent: 60, opened: 38, bought: 3, reshared: 5 },
      { hop: 2, sent: 10, opened: 7, bought: 1, reshared: 0 },
    ],
  },
  {
    id: "flop",
    label: "Flop",
    views: 52_378,
    sales: 0,
    hops: [
      { hop: 1, sent: 60, opened: 24, bought: 0, reshared: 1 },
      { hop: 2, sent: 2, opened: 1, bought: 0, reshared: 0 },
    ],
  },
];

/**
 * Splits a whole-number total over the days in proportion to `curve`,
 * rounding the running total so the days add up exactly.
 */
export function spread(total: number, curve: number[]): number[] {
  const sum = curve.reduce((a, b) => a + Math.max(0, b), 0);
  const shares = sum > 0 ? curve.map((v) => Math.max(0, v) / sum) : curve.map(() => 1 / curve.length);
  let cum = 0;
  let given = 0;
  return shares.map((s, i) => {
    cum += s;
    const upTo = i === shares.length - 1 ? total : Math.round(total * cum);
    const day = upTo - given;
    given = upTo;
    return day;
  });
}

/** The seven days of a scenario, from the ticket's launch curve (expected sales per day). */
export function scenarioDays(s: DemoScenario, curve: number[]): TrackDay[] {
  const views = spread(s.views, curve);
  const sales = spread(s.sales, curve);
  return views.map((v, i) => ({ views: v, sales: sales[i] }));
}
