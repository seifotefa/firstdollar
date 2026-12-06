/**
 * Step 6 (Track it): what the creator records after launch, and the parts of
 * the model's output this step reads. The output types are a subset of
 * api/model_result.ts on the `model` branch (AfterLaunch, Referral).
 */

/** One launch day as entered: null until the creator types a number. */
export type TrackDay = { views: number | null; sales: number | null };

/**
 * Kept on the profile as `track`: the daily views and sales. Who was messaged,
 * opened, bought and passed it on is Seif's hop table (`launch_referral`).
 */
export type TrackState = {
  /** Launch days 1 to 7. */
  days: TrackDay[];
};

export const LAUNCH_DAYS = 7;

export const emptyTrack = (): TrackState => ({
  days: Array.from({ length: LAUNCH_DAYS }, () => ({ views: null, sales: null })),
});

/** The stored state, filled out to seven days whatever was saved. */
export function readTrack(raw: unknown): TrackState {
  const t = (raw ?? {}) as Partial<TrackState>;
  return { days: emptyTrack().days.map((d, i) => ({ ...d, ...(t.days?.[i] ?? {}) })) };
}

export type AfterLaunchOption = {
  product: string;
  price: number;
  p_first_sale_next_30: number;
  ev: number;
  expected_sales: number;
  build_hours: number;
  feasible: boolean;
  fits_remaining_hours: boolean;
  warm_expected_sales: number;
  reach_factor: number;
  warm_factor: number;
};

export type PivotBrief = {
  remaining_hours: number;
  max_price_for_50pct: number | null;
  max_price_searched: number;
  brief: string;
};

export type AfterLaunch = {
  launched: {
    product: string;
    observed: { days: number; views: number; sales: number; price: number; rate: number; expected_sales: number };
    predicted_rate: number;
    weight_on_observed: number;
    p_rate_at_least_predicted: number;
    warm: { sent: number; sent_assumed: boolean; sales: number | null; expected_sales: number } | null;
  }[];
  continue: AfterLaunchOption;
  alternatives: AfterLaunchOption[];
  remaining_hours: number;
  verdict: "too_early" | "keep" | "pivot" | "next_product";
  switch_to: string | null;
  reason: string;
  pivot_brief: PivotBrief | null;
  min_weight: number;
};

export type ReferralHop = {
  hop: number;
  recipients: number;
  buyers: number;
  recipients_p10: number;
  recipients_p90: number;
  buyers_p10: number;
  buyers_p90: number;
};

export type ReferralParameter = { mean: number; p10: number; p90: number };

export type Referral = {
  r: number;
  r_interval: number[];
  by_hop: ReferralHop[];
  extra_buyers: number;
  per_ticket: { name: string; p_first_sale_without: number; p_first_sale_with: number }[];
  drops_off_at_hop: number | null;
  observed: {
    reshare_p: ReferralParameter;
    open_rate: ReferralParameter;
    by_hop: { hop: number; sent: number; opened: number; bought: number; reshared: number; purchase_rate_mean: number }[];
  } | null;
  assumptions: string[];
};
