export type Source = "youtube" | "reddit" | "competitor" | "creator_upload" | "audience_response";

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

export type Evidence = { signalId: string; url: string; quote?: string };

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

export type Recommendation = {
  title: string;
  format: string;
  priceRange: [number, number];
  targetSegment: string;
  confidence: number; // 0-100
  reasons: string[];
  evidence: Evidence[];
};

export type WarmPath = { responderId: string; introducesTo: string; matchesSegment: string };
