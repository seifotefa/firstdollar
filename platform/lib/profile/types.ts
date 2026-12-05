/**
 * The creator profile the model reads (POST /run on the model API).
 * Mirrors model/schema.md on the `model` branch (schema_version 2). Only the
 * fields the platform writes or displays are typed; the rest pass through.
 * Moves to /contracts once the ModelResult/Profile contract is agreed.
 */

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
  [key: string]: unknown;
};
