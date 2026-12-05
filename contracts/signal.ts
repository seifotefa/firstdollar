export type Signal = {
  id: string;
  niche: string;
  source: "youtube" | "reddit" | "competitor" | "creator_upload";
  url: string;
  problem: string;
  engagement: number;
  priceMentioned?: number;
  collectedAt: string;
};

export type CreatorProfile = {
  niche: string;
  followers: Record<string, number>;
  handles: Record<string, string>;
  products: { name: string; price: number; sales: number }[];
};

export type ProductScore = {
  total: number;
  demand: number;
  fit: number;
  price: number;
  proof: number;
  reasons: string[];
  evidence: string[];
};

export type Recommendation = {
  title: string;
  format: string;
  priceRange: [number, number];
  reasons: string[];
  evidence: string[];
};
