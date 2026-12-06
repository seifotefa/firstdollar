/**
 * Step 5: who this product is for. The assistant drafts a brief from what the creator told us,
 * the creator confirms it in four quick questions, and every launch post is written to it.
 * Kept on the profile under `audience_brief`; the model never reads it.
 */

export type AudienceBrief = {
  /** The product it was written for; a new pick needs a new brief. */
  product: string;
  /** One or two sentences: who they are. */
  who: string;
  /** Where they spend time online: platforms, communities, accounts. */
  where: string[];
  /** What they're stuck on, in plain words. */
  pains: string[];
  /** Phrases they actually say, for hooks and first lines. */
  words: string[];
  /** What would stop them buying. */
  objections: string[];
  confirmed: boolean;
  created_at: string;
};

export type AudienceDraftRequest = {
  product: { name: string; type?: string; price?: number | null; target_segment?: string | null; thesis?: string | null };
  creator: { name?: string; occupation?: string; interview?: Record<string, string>; vouches?: string[] };
  /** "Who you want to reach" from step 2. */
  reach_target?: string | null;
};

export type AudienceDraft = Omit<AudienceBrief, "product" | "confirmed" | "created_at">;
