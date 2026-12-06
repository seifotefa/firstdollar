/**
 * The creator profile the model reads (POST /run on the model API).
 * Mirrors model/schema.md on the `model` branch (schema_version 2). Only the
 * fields the platform writes or displays are typed; the rest pass through.
 * Moves to /contracts once the ModelResult/Profile contract is agreed.
 */

import type { FormResponse, NetworkNode, ReferralHop } from "@/lib/ask/form";
import type { Fact } from "./facts";
import type { BuildDoc } from "@/lib/build/types";
import type { AudienceBrief } from "@/lib/launch/audience";
import type { LaunchPlan } from "@/lib/launch/plan";
import type { ModelResult } from "@/lib/model/result";
import type { SocialProfile } from "@/lib/socials/types";

export type InterviewKey =
  | "work"
  | "what_people_ask_me"
  | "credibility"
  | "life_story"
  | "skills"
  | "challenges"
  | "platforms"
  | "goal";

export type Experience = {
  title: string;
  topic?: string;
  start_year: number;
  end_year?: number | null;
  job_zone?: 1 | 2 | 3 | 4 | 5;
  verification?: "claimed" | "linked" | "verified";
  outcomes?: (string | { text: string; count: number })[];
  notes?: string;
};

export type Share = { label: string; share: number };

export type Audience = {
  platform?: string;
  followers: number;
  avg_views_per_post?: number | null;
  segments?: { name: string; share: number; description?: string }[];
  countries?: Share[];
  [key: string]: unknown;
};

export type CandidateProduct = {
  name: string;
  type: string;
  price?: number;
  target_segment?: string;
  thesis?: string;
  [key: string]: unknown;
};

export type ModelProfile = {
  schema_version?: number;
  fictional?: boolean;
  note?: string;
  as_of?: string;
  creator?: { name?: string; handle?: string | null; occupation?: string; [key: string]: unknown };
  interview?: Partial<Record<InterviewKey, string>>;
  experience?: Experience[];
  warm_network?: {
    known_personally_share: number;
    reachable_contacts: number;
    source?: string;
    notes?: string;
  } | null;
  constraints?: { hours_per_week: number; calls: boolean; income_target?: number | null };
  audience?: Audience;
  candidate_products?: CandidateProduct[];
  /** Every account pulled on step 2. Display only; the model reads `audience`. */
  socials?: SocialProfile[];
  /** Text read from the uploaded résumé (step 2). For the AI step to turn into `experience`. */
  resume?: { file_name: string; pages: number; text: string; uploaded_at: string } | null;
  /** Who the creator wants to reach, in their words (step 2). The form asks friends to name people like this. */
  reach_target?: string | null;
  /** The shareable "ask your people" form (step 2). Display and mapping only; the model reads `warm_network`. */
  ask?: {
    form_id: string;
    /** Reads the answers. Kept in this browser only. */
    secret: string;
    share_path: string;
    created_at: string;
    /** The creator's own count of people they could message directly. */
    reachable_contacts?: number | null;
    /** Last answers fetched from the server. */
    responses?: FormResponse[];
    opens?: number;
    /** The form asks friends for intros to the people in reach_target. */
    has_intro?: boolean;
    /** The referral graph, including hops past the creator's own link. */
    network?: NetworkNode[];
    /** Made from /crowd for a live crowd demo. */
    demo?: boolean;
  } | null;
  /** Product ideas the creator typed on step 3, when no candidates were generated. */
  product_ideas?: { name: string; type: string; price: number | null }[];
  /** The last model run (step 3). */
  model_run?: {
    result: ModelResult;
    engine_ms: number;
    ran_at: string;
    /** How many form answers this run included (set by the live crowd page). */
    answers?: number;
    top3?: TopPick[];
    note?: string | null;
    /** The model's #1 that fits the hours. */
    best?: TopPick | null;
    /** The pick with the fewest days to a first dollar; null when it is the best pick. */
    fastest?: TopPick | null;
    /** The product the creator chose on step 3 (same shape as the voice tool choose_product). */
    chosen?: { rank: number; name: string } | null;
  } | null;
  /** The product being written on step 4. */
  build?: BuildDoc | null;
  /** The launch-week plan (step 5). */
  launch?: LaunchPlan | null;
  /** Who the step 5 product is for: drafted by the assistant, confirmed by the creator. */
  audience_brief?: AudienceBrief | null;
  /** Real results; the model blends them with its prior (worth 5 sales). */
  past_sales?: {
    count: number;
    viewers: number;
    avg_price: number | null;
    /** Of `count`, sales from contacts messaged directly, and how many were messaged (model/schema.md). */
    warm_count?: number;
    warm_asked?: number;
  };
  /** Facts about the creator, edited on the Profile page. Absent until they edit one; then their version sticks. */
  facts?: Fact[];
  /** ai's extraction of the interview (factors, skills, story), keyed by its inputs. Reruns reuse it, so only new data moves the model. */
  ai_extract?: { key: string; value: Record<string, unknown> } | null;
  /** Launch week, hop by hop: sent, opened, bought, passed on. Goes to warm_network.referral_observed. */
  launch_referral?: ReferralHop[] | null;
  [key: string]: unknown;
};

/** One of the model's 3 best products (ai's recommendTop3, via POST /api/recommend). Numbers come from the model. */
export type TopPick = {
  rank: 1 | 2 | 3;
  name: string;
  type: string;
  price: number;
  target_segment: string | null;
  thesis: string | null;
  time_to_first_dollar_days: number;
  p_first_sale: number;
  expected_revenue_30d: number;
  creator_hours: number;
  why: string[];
  slow: boolean;
  note: string | null;
};
