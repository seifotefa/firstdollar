// FirstDollar AI. The scoring engine is Tave's model (model branch, POST /run); this package
// interviews the creator, builds the model profile, asks their people, and picks ONE product.
export * from "./types";
export { runModel, MODEL_API_URL, MODEL_SEED } from "./model";
export { startInterview, interviewTurn, buildProfile, type InterviewState, type Attachment } from "./interview";
export { readInsightsScreenshots, proposeSegments, mergeAudience } from "./audience";
export {
  startAudience,
  audienceTurn,
  extractResponse,
  applyResponses,
  type AudienceSession,
  type FirstDollarResponse,
  type Relationship,
} from "./ask";
export {
  recommendTop3,
  recommendOne,
  timeToFirstDollar,
  ProfileIncompleteError,
  type RecommendResult,
  type RecommendedProduct,
  type Recommendation,
} from "./recommend";
export * from "./http";
