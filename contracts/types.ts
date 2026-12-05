// Shared contracts v3. Source of truth for every layer.
// Profile (model input, schema_version 2) and ModelResult (POST /run output).
// Mirrors model/schema.md; field names checked against a live /run response
// (engine 0.7.0). zod schemas are the source of truth; TS types are inferred from them.
// Schemas are passthrough: the engine accepts and echoes extra display fields.
import { z } from "zod";

const Share = z.number().min(0).max(1);
const Labeled = z.object({ label: z.string(), share: Share }).passthrough();

// ---------- profile ----------

export const ExperienceSchema = z
  .object({
    title: z.string().min(1),
    topic: z.string().optional(),
    start_year: z.number(),
    end_year: z.number().nullable().optional(),
    job_zone: z.number().int().min(1).max(5).optional(),
    verification: z.enum(["claimed", "linked", "verified"]).optional(),
    outcomes: z.array(z.union([z.string(), z.object({ text: z.string(), count: z.number() })])).optional(),
    notes: z.string().optional(),
  })
  .passthrough();

export const WarmNetworkSchema = z
  .object({
    known_personally_share: Share,
    reachable_contacts: z.number().int().min(0),
    source: z.string().optional(),
    notes: z.string().optional(),
  })
  .passthrough();

export const SkillSchema = z
  .object({
    name: z.string(),
    proficiency: z.number().int().min(1).max(5).nullable().optional(),
    evidence_quote: z.string().optional(),
  })
  .passthrough();

export const StorySchema = z
  .object({
    challenges: z.array(z.string()).optional(),
    transformation: z.object({ from: z.string(), to: z.string() }).optional(),
    evidence_quotes: z.array(z.string()).optional(),
  })
  .passthrough();

export const ConstraintsSchema = z
  .object({
    hours_per_week: z.number().min(0),
    calls: z.boolean(),
    income_target: z.number().nullable().optional(),
  })
  .passthrough();

export const SegmentSchema = z.object({ name: z.string(), share: Share, description: z.string().optional() }).passthrough();

export const PostSchema = z
  .object({
    views: z.number().min(0),
    date: z.string().optional(),
    label: z.string().optional(),
    likes: z.number().optional(),
    comments: z.number().optional(),
    reposts: z.number().optional(),
    shares: z.number().optional(),
    sponsored: z.boolean().optional(),
    tags: z.array(z.string()).optional(),
  })
  .passthrough();

export const GrowthSchema = z
  .object({ days: z.number().positive(), net_followers: z.number().optional(), gross_follows: z.number().optional() })
  .passthrough();

export const AudienceSchema = z
  .object({
    platform: z.string().optional(),
    followers: z.number().min(0),
    avg_views_per_post: z.number().positive().nullable().optional(),
    std_views_per_post: z.number().min(0).nullable().optional(),
    posts_last_90_days: z.number().nullable().optional(),
    engagement_rate: z.number().min(0).max(1).nullable().optional(),
    segments: z.array(SegmentSchema).optional(),
    posts: z.array(PostSchema).optional(),
    growth: z.array(GrowthSchema).optional(),
    countries: z.array(Labeled).optional(),
    gender: z.array(Labeled).optional(),
    languages: z.array(Labeled).optional(),
    age_bands: z.array(Labeled).optional(),
    job_titles: z.array(Labeled).optional(),
    industries: z.array(Labeled).optional(),
    seniority: z.array(Labeled).optional(),
    locations: z.array(Labeled).optional(),
  })
  .passthrough();

export const FitScoreSchema = z.union([
  z.number().min(0).max(1),
  z.object({ mean: z.number().min(0).max(1), sd: z.number().min(0).optional(), source: z.string().optional() }),
  z.array(z.number().min(0).max(1)).min(1),
]);

export const ProductTypeSchema = z.enum(["download", "course", "meeting", "membership", "webinar", "community"]);

export const RelevanceSchema = z.object({
  experience: z.string(),
  level: z.enum(["same", "adjacent", "unrelated"]),
  reason: z.string(),
});

export const CandidateProductSchema = z
  .object({
    name: z.string().min(1),
    type: ProductTypeSchema,
    target_segment: z.string().optional(),
    thesis: z.string().optional(),
    fit_score: FitScoreSchema,
    price: z.number().positive().optional(),
    topic: z.string().optional(),
    download_kind: z.enum(["guide", "template"]).optional(),
    sessions: z.number().positive().optional(),
    video_hours: z.number().positive().optional(),
    setup_hours: z.number().min(0).optional(),
    weekly_hours: z.number().min(0).optional(),
    key_risk: z.string().optional(),
    source: z.string().optional(),
    experience_relevance: z.array(RelevanceSchema).optional(),
  })
  .passthrough();

export const FACTOR_KEYS = [
  "expertise_depth",
  "credibility",
  "transformation_strength",
  "reach",
  "audience_purchasing_power",
  "niche_specificity",
  "demand_pull",
  "teaching_ability_and_capacity",
] as const;
export type FactorKey = (typeof FACTOR_KEYS)[number];

export const FactorSchema = z.object({
  mean: z.number().min(0).max(1),
  sd: z.number().min(0),
  source: z.enum(["judged", "computed", "judged_and_computed"]),
  basis: z.string(),
  quotes: z.array(z.string()).min(1),
  insufficient_evidence: z.boolean(),
});

export const FactorsSchema = z.object(
  Object.fromEntries(FACTOR_KEYS.map((k) => [k, FactorSchema])) as Record<FactorKey, typeof FactorSchema>,
);

export const PastSalesSchema = z
  .object({ count: z.number().nullable(), viewers: z.number().nullable(), avg_price: z.number().nullable().optional() })
  .passthrough();

export const INTERVIEW_KEYS = [
  "life_story",
  "work",
  "skills",
  "what_people_ask_me",
  "challenges",
  "platforms",
  "credibility",
  "goal",
] as const;
export type InterviewKey = (typeof INTERVIEW_KEYS)[number];

export const ProfileSchema = z
  .object({
    schema_version: z.literal(2).optional(),
    creator: z.object({ handle: z.string().nullable().optional(), name: z.string().nullable().optional() }).passthrough().optional(),
    as_of: z.union([z.string(), z.number()]).optional(),
    interview: z.record(z.string(), z.string()).optional(),
    experience: z.array(ExperienceSchema).optional(),
    warm_network: WarmNetworkSchema.nullable().optional(),
    skills: z.array(SkillSchema).optional(),
    story: StorySchema.optional(),
    interests: z.array(z.string()).optional(),
    constraints: ConstraintsSchema,
    audience: AudienceSchema,
    past_sales: PastSalesSchema.nullable().optional(),
    candidate_products: z.array(CandidateProductSchema).min(1),
    factors: FactorsSchema.nullable().optional(),
    sources: z.record(z.string(), z.string()).optional(),
    fictional: z.boolean().optional(),
    note: z.string().optional(),
  })
  .passthrough();

/** A profile before candidate products are generated (recommendOne fills them in). */
export const ProfileInputSchema = ProfileSchema.extend({ candidate_products: z.array(CandidateProductSchema).optional() });

export type Experience = z.infer<typeof ExperienceSchema>;
export type WarmNetwork = z.infer<typeof WarmNetworkSchema>;
export type Skill = z.infer<typeof SkillSchema>;
export type Story = z.infer<typeof StorySchema>;
export type Constraints = z.infer<typeof ConstraintsSchema>;
export type Segment = z.infer<typeof SegmentSchema>;
export type Post = z.infer<typeof PostSchema>;
export type Audience = z.infer<typeof AudienceSchema>;
export type FitScore = z.infer<typeof FitScoreSchema>;
export type ProductType = z.infer<typeof ProductTypeSchema>;
export type CandidateProduct = z.infer<typeof CandidateProductSchema>;
export type Factor = z.infer<typeof FactorSchema>;
export type Factors = z.infer<typeof FactorsSchema>;
export type PastSales = z.infer<typeof PastSalesSchema>;
export type Sources = Record<string, string>;
export type Profile = z.infer<typeof ProfileSchema>;
export type ProfileInput = z.infer<typeof ProfileInputSchema>;

// ---------- model output (POST /run) ----------

const Dist = z.object({ mean: z.number(), median: z.number(), p10: z.number(), p90: z.number(), std: z.number() }).passthrough();

export const DriverStepSchema = z
  .object({ key: z.string(), label: z.string(), value: z.number(), rate_after: z.number(), reason: z.string() })
  .passthrough();

export const TicketSchema = z
  .object({
    rank: z.number(),
    name: z.string(),
    type: z.string(),
    target_segment: z.string().nullable().optional(),
    segment_share: z.number().nullable().optional(),
    thesis: z.string().nullable().optional(),
    feasible: z.boolean(),
    price: z.number(),
    price_source: z.string().optional(),
    resimulated: z.boolean().optional(),
    revenue: Dist,
    expected_sales: z.number(),
    p_at_least_one_sale: z.number(),
    p_hit_income_target: z.number().nullable().optional(),
    creator_hours: z.number(),
    revenue_per_creator_hour: z.number().nullable().optional(),
    within_time_budget: z.boolean(),
    budget_flag: z.string().nullable(),
    outreach_expected_sales: z.number().optional(),
    hours: z
      .object({
        parts: z.array(z.object({ part: z.string(), hours: z.number(), ai_cut: z.number(), hours_after_ai: z.number() }).passthrough()),
        creation_hours: z.number(),
        hours_per_sale: z.number(),
        ai_assisted: z.boolean(),
      })
      .passthrough(),
    launch: z
      .object({ days: z.array(z.number()), expected_sales: z.array(z.number()), cart_close_day: z.number().nullable() })
      .passthrough(),
    drivers: z
      .object({
        unit: z.string(),
        base_rate: z.number(),
        base_reason: z.string(),
        steps: z.array(DriverStepSchema),
        final_rate: z.number(),
        clipped: z.boolean(),
      })
      .passthrough(),
    key_risk: z.string().nullable().optional(),
    notes: z.union([z.string(), z.array(z.string())]).nullable().optional(),
    fan_chart: z.unknown().optional(),
  })
  .passthrough();

export const ModelResultSchema = z
  .object({
    model_version: z.string(),
    seed: z.number(),
    n_draws: z.number(),
    horizon_days: z.number(),
    ranking_metric: z.string(),
    hours_budget_30_days: z.number(),
    reach_source: z.string(),
    reach_note: z.string(),
    conversion_basis: z.enum(["prior_only", "prior_and_own_sales"]),
    conversion_note: z.string(),
    factors: z.unknown().nullable().optional(),
    sources: z.record(z.string(), z.string()).nullable().optional(),
    missing_fields: z.array(z.string()),
    tickets: z.array(TicketSchema),
    stability: z
      .object({ p_top_unchanged: z.number(), mean_kendall_tau: z.number(), note: z.string() })
      .passthrough()
      .nullable(),
    warnings: z.array(z.string()),
    model_warnings: z.array(z.string()).optional(),
    summary: z.string(),
  })
  .passthrough();

export type DriverStep = z.infer<typeof DriverStepSchema>;
export type Ticket = z.infer<typeof TicketSchema>;
export type ModelResult = z.infer<typeof ModelResultSchema>;

/** 400 invalid_profile from the model API. */
export type ModelProblems = { error: string; message: string; problems?: string[] };

// ---------- ai → platform ----------

/** recommendOne(profile): the one product with the quickest time to first dollar among
 *  products with ≥50% chance of a first sale inside the creator's hours. */
export type RecommendOneResult = {
  product: CandidateProduct;
  ticket: Ticket;
  timeToFirstDollarDays: number;
  why: string[];
  alternatives: { name: string; timeToFirstDollarDays: number }[];
  modelResult: ModelResult;
};

// ---------- people layer ----------

// Answers from people who already know the creator (audience questionnaire).
export type AudienceResponse = {
  id: string;
  creatorId: string;
  relationship: "follower" | "buyer" | "friend";
  wantsHelpWith: string; // "what are you stuck on?"
  wouldPayFor?: string;
  priceWillingness?: number;
  whyNotBought?: string; // for followers who haven't bought
  canIntroduce?: string[]; // people they'd share it with (names only, opt-in)
  consent: boolean;
  createdAt: string;
};


// ---------- v2 (superseded) ----------

export type Source = "youtube" | "reddit" | "competitor" | "creator_upload" | "audience_response";


/** @deprecated v2 scoring, replaced by the model. Deleted once all agents ACK. */
export type Signal = {
  id: string;
  niche: string;
  source: Source;
  url: string;
  title: string;
  author?: string;
  publishedAt?: string;
  problem: string; // the pain in plain words
  quote?: string; // short verbatim snippet, <200 chars
  engagement: number; // likes/upvotes/views, normalized 0-1
  commentCount?: number;
  priceMentioned?: number;
  collectedAt: string;
};


export type Product = {
  id: string;
  name: string;
  description: string;
  url?: string;
  price: number;
  sales: number;
};


export type CreatorProfile = {
  id: string;
  name: string;
  niche: string;
  audienceSize: number; // total followers across platforms
  followers: Record<string, number>; // per platform
  handles: Record<string, string>;
  products: Product[];
};

// People layer (theme): answers from people who already know the creator

export type Evidence = { signalId: string; url: string; quote?: string };


/** @deprecated v2 scoring, replaced by the model. Deleted once all agents ACK. */
export type ProductScore = {
  productId: string;
  total: number; // 0-100
  demand: number; // 0-100
  fit: number; // 0-100
  price: number; // 0-100
  proof: number; // 0-100
  conversionRate: number; // sales / audienceSize
  reasons: string[];
  evidence: Evidence[];
};


/** @deprecated v2 scoring, replaced by the model. Deleted once all agents ACK. */
export type Recommendation = {
  title: string;
  format: string;
  priceRange: [number, number];
  targetSegment: string;
  confidence: number; // 0-100
  reasons: string[];
  evidence: Evidence[];
};


/** @deprecated v2 scoring, replaced by the model. Deleted once all agents ACK. */
export type WarmPath = { responderId: string; introducesTo: string; matchesSegment: string };
