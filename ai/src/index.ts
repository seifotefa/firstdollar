// STUB: returns fixture data. ai-agent replaces this with the real Stanley engine.
import type {
  AudienceResponse,
  CreatorProfile,
  Product,
  ProductScore,
  Recommendation,
  Signal,
  WarmPath,
} from "@contracts/types";
import expectedScore from "@contracts/fixtures/expected-score.json";

// v1 weights — see contracts/interfaces.md
export const WEIGHTS = { demand: 0.35, fit: 0.3, price: 0.2, proof: 0.15 } as const;

export async function scoreProduct(
  profile: CreatorProfile,
  product: Product,
  _signals: Signal[],
  _responses: AudienceResponse[],
): Promise<ProductScore> {
  return {
    ...(expectedScore as ProductScore),
    productId: product.id,
    conversionRate: profile.audienceSize > 0 ? product.sales / profile.audienceSize : 0,
  };
}

export async function recommend(
  _profile: CreatorProfile,
  _signals: Signal[],
  _responses: AudienceResponse[],
): Promise<Recommendation[]> {
  return [
    {
      title: "Internship Interview Sprint",
      format: "4-week cohort with live mock interviews",
      priceRange: [39, 59],
      targetSegment: "students who get interviews but fail them",
      confidence: 78,
      reasons: ["Interview failure is the top blocker among buyers and followers who answered."],
      evidence: [
        {
          signalId: "sample-rd-03",
          url: "https://www.reddit.com/r/csMajors/comments/sample03/",
          quote: "I can grind LeetCode alone but fall apart when someone is watching.",
        },
      ],
    },
    {
      title: "Cold Email & Referral Playbook",
      format: "template pack + tracker",
      priceRange: [15, 25],
      targetSegment: "students with no network",
      confidence: 64,
      reasons: ["Referrals are a top pain with high engagement and a proven competitor price point."],
      evidence: [
        {
          signalId: "sample-rd-04",
          url: "https://www.reddit.com/r/cscareerquestions/comments/sample04/",
          quote: "Everyone says get a referral. From who? I don't know a single engineer.",
        },
      ],
    },
  ];
}

export async function askQuestions(_profile: CreatorProfile): Promise<string[]> {
  return [
    "What are you most stuck on right now?",
    "What would you pay for help with, and roughly how much?",
    "If you follow me but haven't bought anything, what stopped you?",
    "Who do you know who has the same problem? (first names only, optional)",
  ];
}

export function warmPaths(responses: AudienceResponse[], recs: Recommendation[]): WarmPath[] {
  const segment = recs[0]?.targetSegment;
  if (!segment) return [];
  return responses
    .filter((r) => r.consent)
    .flatMap((r) =>
      (r.canIntroduce ?? []).map((name) => ({ responderId: r.id, introducesTo: name, matchesSegment: segment })),
    );
}
