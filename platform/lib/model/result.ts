/**
 * The parts of the model's output (POST /run) that step 3 shows.
 * A subset of api/model_result.ts on the `model` branch; unknown keys pass through.
 */

export type Dist = { mean: number; median: number; p10: number; p90: number; std: number };

export type DriverStep = { key: string; label: string; value: number; rate_after: number; reason: string };

export type Ticket = {
  rank: number;
  name: string;
  type: string;
  target_segment?: string | null;
  thesis?: string | null;
  feasible: boolean;
  price: number;
  price_source?: string;
  revenue: Dist;
  expected_sales: number;
  p_at_least_one_sale: number;
  creator_hours: number;
  within_time_budget: boolean;
  budget_flag: string | null;
  fit_score?: number;
  fit_source?: string;
  key_risk?: string | null;
  notes?: string[] | string | null;
  resimulated?: boolean;
  channels?: { promo_impressions: number; social_expected_sales: number; warm_expected_sales: number; warm_share: number };
  /** Sales the model expects from messaging the creator's own contacts (the after-launch verdict's forecast). */
  outreach_expected_sales?: number;
  /** Bookings the creator's hours allow in 30 days, for meeting products; null otherwise. */
  capacity?: number | null;
  reach?: { centre: number; p10: number; p50: number; p90: number; source: string };
  launch: { days: number[]; expected_sales: number[]; cart_close_day: number | null };
  drivers: {
    unit: string;
    base_rate: number;
    base_reason: string;
    steps: DriverStep[];
    final_rate: number;
    clipped: boolean;
  };
  fan_chart?: { day: number[]; p10: number[]; p50: number[]; p90: number[] };
  [key: string]: unknown;
};

export type ReachSignal = {
  source: string;
  note: string;
  centre: number;
  sigma: number;
  tier_prior_centre?: number;
  posts_used?: number;
  posts_needed?: number;
  post_fit?: { n: number; median: number; log_sd: number };
  posts_excluded?: { label: string; views: number; reason: string }[];
};

export type ModelResult = {
  model_version: string;
  n_draws: number;
  horizon_days: number;
  hours_budget_30_days: number;
  ranking_rule?: string;
  reach_source: string;
  reach_note: string;
  conversion_note: string;
  tickets: Ticket[];
  warnings: string[];
  missing_fields: string[];
  signals?: { reach?: ReachSignal; [key: string]: unknown };
  warm_network?: { reachable_contacts: number; weighted_contacts?: number; applied?: boolean; note?: string } | null;
  stability?: {
    runs: number;
    p_top_unchanged: number;
    mean_kendall_tau: number;
    top_share?: Record<string, number>;
    most_flipping_parameter?: { parameter: string; flip_share: number; new_top: string | null } | null;
    note?: string;
  } | null;
  winners_curse?: {
    resimulated: string[];
    winner: string;
    selection_estimate: number;
    resimulated_estimate: number;
    change: number;
  } | null;
  fit_spread?: { warning?: string | null } | null;
  /** The referral chain (model/referral.py). Null unless warm_network.referral is enabled. Never changes the ranking. */
  referral?: Referral | null;
  caveats?: string[];
  [key: string]: unknown;
};

export type Referral = {
  /** Branching factor: new openers per opener. Below 1, chains die out. */
  r: number;
  r_interval: [number, number];
  by_hop: { hop: number; recipients: number; buyers: number; recipients_p10: number; recipients_p90: number; buyers_p10: number; buyers_p90: number }[];
  /** Expected buyers from hop 2 on (hop 1 is already in the warm sales). */
  extra_buyers: number;
  per_ticket: { name: string; p_first_sale_without: number; p_first_sale_with: number }[];
  drops_off_at_hop: number | null;
  observed: {
    reshare_p: { mean: number; p10: number; p90: number };
    open_rate: { mean: number; p10: number; p90: number };
    by_hop: { hop: number; sent: number; opened: number; bought: number; reshared: number; purchase_rate_mean: number }[];
  } | null;
  assumptions: string[];
};
