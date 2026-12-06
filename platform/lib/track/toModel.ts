/**
 * What Track knows, as model inputs (model/schema.md on the `model` branch).
 *
 * Two sources, one each:
 * - the 7-day table (`track.days`): views and sales per launch day;
 * - Seif's hop table (`launch_referral`): per hop, sent, opened, bought and
 *   passed on. It goes to the model as `warm_network.referral_observed`
 *   through `cleanObserved` (lib/ask/form.ts), the platform's one set of
 *   rules for it.
 *
 * Mapped to:
 * - `launch_results` for the launched product: the days entered, views,
 *   sales, the ticket's price, `warm_sent` and `warm_sales` from hop 1 (sent,
 *   bought). Buyers from hop 2 on came through the referral chain, so, as on
 *   Seif's results card, they are left out of `sales`: they are in
 *   `referral_observed`, not the per-view evidence.
 * - `warm_network.referral` and `referral_observed` when the profile's own
 *   warm network has none (a profile without a form, like the demo); with a
 *   form, buildModelInput already sends them from `launch_referral`.
 *
 * No React and no fetch; the check next to it runs under node.
 */

import { cleanObserved, type ReferralHop } from "@/lib/ask/form";
import type { LaunchTask } from "@/lib/launch/plan";
import type { TrackState } from "./types";

export type LaunchResult = {
  product: string;
  days: number;
  views: number;
  sales: number;
  price?: number;
  warm_sent?: number;
  warm_sales?: number;
};

export type ModelFields = {
  launch_results: LaunchResult[] | null;
  /** For a warm network that has no referral block of its own. */
  referral: { enabled: true; opted_in_contacts: number } | null;
  referral_observed: ReferralHop[] | null;
  /** Why something was left out or capped, for the screen. */
  notes: string[];
};

export type ToModelInput = {
  track: TrackState;
  /** profile.launch_referral, as typed. */
  hops: ReferralHop[] | null | undefined;
  product: { name: string; price?: number | null };
  /** warm_network.reachable_contacts in the profile sent to the model; null without a warm network. */
  reachable: number | null | undefined;
  /** People the launch plan messages directly: the opted-in group until hop 1 says otherwise. */
  plannedDms: number;
};

const whole = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? 0 : Math.max(0, Math.round(n)));

/** People a direct-message task goes to: the plan writes them as "18 close contacts". */
export function dmRecipients(task: LaunchTask): number {
  const m = /^\s*(\d+)/.exec(task.who ?? "");
  return m ? Number(m[1]) : 0;
}

export const plannedDms = (tasks: LaunchTask[]) => tasks.filter((t) => t.kind === "dm").reduce((s, t) => s + dmRecipients(t), 0);

/** The days entered so far: the last day with any number, and the sums up to it. */
export function launchTotals(track: TrackState) {
  let days = 0;
  let views = 0;
  let sales = 0;
  track.days.forEach((d, i) => {
    if (d.views != null || d.sales != null) days = i + 1;
    views += whole(d.views);
    sales += whole(d.sales);
  });
  return { days, views, sales };
}

/** What cleanObserved drops from the rows as typed, in words. */
function hopNotes(rows: ReferralHop[], kept: ReferralHop[] | null): string[] {
  const notes: string[] = [];
  rows.forEach((r, i) => {
    const k = kept?.[i];
    if (!k) {
      // cleanObserved stops at the first hop without "Sent"; say why a filled-in row was left out.
      if (!(r.sent || r.opened || r.bought || r.reshared)) return;
      notes.push(whole(r.sent) ? `Hop ${i + 1} is used once hop ${i} has "Sent".` : `Hop ${i + 1} needs "Sent" before the model uses it.`);
      return;
    }
    if (whole(r.bought) > k.bought || whole(r.reshared) > k.reshared) notes.push(`Hop ${i + 1}: buyers and people passing it on can't be more than "Opened" (${k.opened}); counted up to that.`);
    else if (whole(r.opened) > k.opened) notes.push(`Hop ${i + 1}: "Opened" counted as ${k.opened}, the number sent.`);
  });
  return notes;
}

export function toModel({ track, hops, product, reachable, plannedDms: planned }: ToModelInput): ModelFields {
  const notes: string[] = [];
  const reach = reachable != null && reachable > 0 ? whole(reachable) : 0;
  const rows = hops ?? [];
  const observed = cleanObserved(rows);
  notes.push(...hopNotes(rows, observed));
  const hop1 = observed?.[0] ?? null;
  const chainBought = (observed ?? []).slice(1).reduce((s, h) => s + h.bought, 0);

  // launch_results: needs at least one day entered and some views (the engine's rate is per view).
  let launch_results: LaunchResult[] | null = null;
  const totals = launchTotals(track);
  if (totals.days > 0 && totals.views <= 0) notes.push("Add the views from your launch posts to get a verdict: the model judges sales per view.");
  if (totals.days > 0 && totals.views > 0) {
    const throughPeople = (hop1?.bought ?? 0) + chainBought;
    if (throughPeople > totals.sales) {
      notes.push(`Sales through your people (${throughPeople}) are more than your total sales (${totals.sales}). Add them to the daily sales too.`);
    }
    let sales = Math.max(0, totals.sales - chainBought);
    if (sales > totals.views) {
      notes.push(`Sales (${sales}) can't be more than views; counted as ${totals.views}.`);
      sales = totals.views;
    }
    const row: LaunchResult = { product: product.name, days: totals.days, views: totals.views, sales };
    if (product.price != null && product.price > 0) row.price = product.price;
    if (reach > 0 && hop1) {
      const sent = Math.min(hop1.sent, reach);
      if (hop1.sent > reach) notes.push(`Hop 1 sent (${hop1.sent}) is more than the ${reach} people you can message; counted as ${reach}.`);
      row.warm_sent = sent;
      row.warm_sales = Math.min(hop1.bought, sales, sent);
    }
    launch_results = [row];
  }

  // The referral chain, for a warm network without one of its own.
  const optedIn = Math.min(reach, Math.max(planned, hop1?.sent ?? 0));
  const referral = reach > 0 && optedIn > 0 ? { enabled: true as const, opted_in_contacts: optedIn } : null;
  return { launch_results, referral, referral_observed: referral ? observed : null, notes };
}

/** The model profile with Track's fields added. A warm network that already has a referral block keeps it. */
export function applyToModel(profile: Record<string, unknown>, f: ModelFields): Record<string, unknown> {
  const out: Record<string, unknown> = { ...profile };
  if (f.launch_results) out.launch_results = f.launch_results;
  const wn = profile.warm_network as Record<string, unknown> | null | undefined;
  if (wn && !wn.referral && f.referral) {
    out.warm_network = { ...wn, referral: f.referral, ...(f.referral_observed ? { referral_observed: f.referral_observed } : {}) };
  }
  return out;
}
