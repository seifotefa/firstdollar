/**
 * "Play launch week" (demo mode only): a scripted good week and flop,
 * spread over the seven days by the shape of the model's own launch curve.
 * Marcus (the demo persona) has fixed weeks; any other profile gets weeks
 * derived from the model's forecast for the product Track follows.
 * Deterministic: the same ticket always gives the same days.
 */

import type { ReferralHop } from "@/lib/ask/form";
import type { Ticket } from "@/lib/model/result";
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

/** The model's forecast for launch week (days 1 to 7) that a scripted week is built from. */
export type WeekForecast = {
  /** Promo views over days 1 to 7. */
  views: number;
  /** Sales the model expects from those views (the after-launch verdict's own rate). */
  viewSales: number;
  /** Sales the model expects from messaging the creator's contacts. */
  contactSales: number;
  /** Contacts the creator can message (the model input's warm_network.reachable_contacts). */
  reach: number;
};

/**
 * The forecast for launch week: the 30-day promo views times the share of
 * the launch curve that falls in days 1 to 7, the per-view rate on those
 * views, and the outreach forecast. Null when the ticket has no promo views.
 */
export function weekForecast(ticket: Ticket, reachable: number | null | undefined): WeekForecast | null {
  const impressions = ticket.channels?.promo_impressions ?? ticket.reach?.centre ?? 0;
  if (!(impressions > 0)) return null;
  const { days, expected_sales } = ticket.launch;
  const all = expected_sales.reduce((a, b) => a + Math.max(0, b), 0);
  const week = expected_sales.reduce((a, b, i) => a + (days[i] <= 7 ? Math.max(0, b) : 0), 0);
  const views = Math.round(impressions * (all > 0 ? week / all : 1));
  if (views < 1) return null;
  const reach = reachable != null && reachable > 0 ? Math.floor(reachable) : 0;
  return {
    views,
    viewSales: views * ticket.drivers.final_rate,
    contactSales: reach > 0 ? (ticket.outreach_expected_sales ?? ticket.channels?.warm_expected_sales ?? 0) : 0,
    reach,
  };
}

/**
 * Weeks from a forecast, with Marcus's ratios for the hop table (about 63%
 * of messages opened, 13% of openers passing it on, two people reached per
 * pass-on). "Sent" is never more than the creator can message.
 * Good week: views as forecast, sales from them 1.1x the forecast, contact
 * sales as forecast, one buyer through a friend.
 * Flop: the same views, no sales, a low hop table.
 */
export function scenariosFrom(f: WeekForecast): DemoScenario[] {
  const sent = f.reach;
  const viewSales = Math.max(1, Math.round(1.1 * f.viewSales));
  const opened = Math.round(0.63 * sent);
  const bought = Math.min(Math.round(f.contactSales), opened);
  const reshared = Math.min(opened, Math.max(1, Math.round(0.13 * opened)));
  const sent2 = 2 * reshared;
  const opened2 = Math.round(0.7 * sent2);
  const bought2 = Math.min(1, opened2);
  const flopOpened = Math.round(0.4 * sent);
  const flopReshared = Math.min(1, flopOpened);
  const table = (rows: number[][]): ReferralHop[] =>
    sent > 0 ? rows.map(([hop, s, o, b, r]) => ({ hop, sent: s, opened: o, bought: b, reshared: r })) : [];
  return [
    {
      id: "good",
      label: "Good week",
      views: f.views,
      sales: viewSales + (sent > 0 ? bought + bought2 : 0),
      hops: table([
        [1, sent, opened, bought, reshared],
        [2, sent2, opened2, bought2, 0],
      ]),
    },
    {
      id: "flop",
      label: "Flop",
      views: f.views,
      sales: 0,
      hops: table([
        [1, sent, flopOpened, 0, flopReshared],
        [2, 2 * flopReshared, flopReshared, 0, 0],
      ]),
    },
  ];
}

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
