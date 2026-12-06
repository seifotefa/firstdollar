/**
 * The model's expected sales for Track's "Actual vs expected" line and week total.
 *
 * Once launch numbers are in, the engine's after_launch block says what it expected
 * GIVEN THE OBSERVED VIEWS (the figures the verdict quotes): observed.expected_sales
 * (views x the predicted per-view rate) plus warm.expected_sales (contacts messaged x
 * the predicted outreach rate). That total is spread over the days in proportion to
 * each day's views, so the line follows the days that actually happened.
 * Before any numbers (no after_launch block for this product), the typical launch
 * from the shared helper.
 */

import { launchCurve } from "@/lib/launch/plan";
import type { Ticket } from "@/lib/model/result";
import type { AfterLaunch, TrackDay } from "./types";

export type ExpectedLine = {
  /** Expected sales on each of the seven launch days. */
  daily: number[];
  total: number;
  givenViews: boolean;
  /** Legend label. */
  label: string;
  /** Short form for inline text. */
  kind: string;
};

export function expectedLine(ticket: Ticket, verdict: AfterLaunch | null | undefined, days: TrackDay[]): ExpectedLine {
  const launched = verdict?.launched.find((l) => l.product === ticket.name);
  const views = days.map((d) => Math.max(0, d.views ?? 0));
  const seen = views.reduce((a, b) => a + b, 0);
  if (launched && seen > 0) {
    const total = launched.observed.expected_sales + (launched.warm?.expected_sales ?? 0);
    return {
      daily: views.map((v) => (total * v) / seen),
      total,
      givenViews: true,
      label: "Model, given your views",
      kind: "given your views",
    };
  }
  const curve = launchCurve(ticket);
  const daily = ticket.launch.expected_sales.map((e) => e * curve.scale);
  return {
    daily,
    total: daily.reduce((a, b) => a + b, 0),
    givenViews: false,
    label: curve.typical ? "Model, typical launch" : "Model, on average",
    kind: curve.typical ? "typical launch" : "on average",
  };
}
