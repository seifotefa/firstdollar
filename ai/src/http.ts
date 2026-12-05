// Route adapters for platform-agent. Plain async functions: JSON in, JSON out, never throw.
// Errors come back as { error, problems?, questions? }. A Next.js route is one line, e.g.
//   export const POST = async (req: Request) => toResponse(await interviewTurnRoute(await req.json()));
//   export const POST = async (req: Request, { params }) => toResponse(await askTurnRoute((await params).creatorId, await req.json()));
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import {
  type AudienceSession,
  type FirstDollarResponse,
  applyResponses,
  audienceTurn,
  extractResponse,
  startAudience,
} from "./ask";
import { listResponses, saveResponse } from "./ask/store";
import { proposeSegments, readInsightsScreenshots } from "./audience";
import { type InterviewState, buildProfile, interviewTurn, startInterview } from "./interview";
import { ProfileIncompleteError, type RecommendResult, type Recommendation, recommendOne, recommendTop3 } from "./recommend";
import { type Audience, AudienceSchema, type ProfileInput, ProfileInputSchema, type Segment } from "./types";

export type ApiError = { error: string; problems?: string[]; questions?: string[] };
export type ApiResult<T> = T | ApiError;

// ---------- bodies ----------

const ChatTurn = z.object({ role: z.enum(["assistant", "user"]), text: z.string().max(20_000), at: z.string() });
const InterviewStateSchema = z.object({
  sessionId: z.string(),
  turns: z.array(ChatTurn).max(100),
  answers: z.record(z.string(), z.string().max(20_000)),
  current: z.string().nullable(),
  followedUp: z.array(z.string()),
  documents: z.array(z.object({ name: z.string(), text: z.string().max(50_000) })).max(5),
  audienceKnown: z.boolean(),
  done: z.boolean(),
});
const Attachment = z.object({
  name: z.string().max(300),
  mime: z.string().max(200),
  text: z.string().max(200_000).optional(),
  bytesBase64: z.string().max(8_000_000).optional(),
});
const Image = z.object({ name: z.string().max(300), mime: z.string().max(100), bytesBase64: z.string().max(8_000_000) });
const Relationship = z.enum(["follower", "buyer", "friend"]);
const AudienceSessionSchema = z.object({
  creatorId: z.string().min(1),
  relationship: Relationship,
  topic: z.string(),
  turns: z.array(ChatTurn).max(12),
  done: z.boolean(),
});

export const Bodies = {
  interviewStart: z.object({ audienceKnown: z.boolean().optional() }).optional(),
  interviewTurn: z.object({ state: InterviewStateSchema, message: z.string().max(4000), attachments: z.array(Attachment).max(3).optional() }),
  interviewFinish: z.object({
    state: InterviewStateSchema,
    audience: AudienceSchema.partial().optional(),
    audienceSources: z.record(z.string(), z.string()).optional(),
    creator: z.object({ name: z.string().optional(), handle: z.string().optional() }).optional(),
  }),
  screenshots: z.object({ images: z.array(Image).min(1).max(6) }),
  segments: z.object({ profile: ProfileInputSchema }),
  askStart: z.object({ profile: ProfileInputSchema, relationship: Relationship, topic: z.string().max(200).optional() }),
  askTurn: z.object({ profile: ProfileInputSchema, session: AudienceSessionSchema, answer: z.string().max(2000) }),
  askSubmit: z.object({ profile: ProfileInputSchema, session: AudienceSessionSchema, consent: z.boolean() }),
  recommend: z.object({ profile: ProfileInputSchema, applyStoredResponses: z.string().optional() }),
};

// ---------- helpers ----------

async function run<T>(fn: () => Promise<T> | T): Promise<ApiResult<T>> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof z.ZodError) return { error: `invalid request: ${z.prettifyError(err)}` };
    if (err instanceof ProfileIncompleteError) return { error: err.message, problems: err.problems, questions: err.questions };
    return { error: (err as Error).message || "unexpected error" };
  }
}

export function isError(r: unknown): r is ApiError {
  return Boolean(r && typeof r === "object" && "error" in r);
}

/** Web-standard Response: 400 for { error }, 200 otherwise. */
export function toResponse(result: unknown): Response {
  return Response.json(result, { status: isError(result) ? 400 : 200 });
}

function sameCreator(creatorId: string, session: AudienceSession): void {
  if (session.creatorId !== creatorId) throw new Error("session.creatorId does not match :creatorId");
}

// ---------- interview ----------

/** POST /api/interview/start  body: { audienceKnown? } -> { state, reply } */
export function interviewStartRoute(body?: unknown): Promise<ApiResult<{ state: InterviewState; reply: string }>> {
  return run(() => {
    const b = Bodies.interviewStart.parse(body ?? {});
    const state = startInterview({ audienceKnown: b?.audienceKnown });
    return { state, reply: state.turns[0].text };
  });
}

/** POST /api/interview/turn  body: { state, message, attachments? } -> { state, reply } */
export function interviewTurnRoute(body: unknown): Promise<ApiResult<{ state: InterviewState; reply: string }>> {
  return run(async () => {
    const b = Bodies.interviewTurn.parse(body);
    return interviewTurn(b.state as InterviewState, b.message, b.attachments ?? []);
  });
}

/** POST /api/interview/finish  body: { state, audience?, audienceSources?, creator? } -> { profile } (no candidate_products yet) */
export function interviewFinishRoute(body: unknown): Promise<ApiResult<{ profile: ProfileInput }>> {
  return run(async () => {
    const b = Bodies.interviewFinish.parse(body);
    return { profile: await buildProfile(b.state as InterviewState, { audience: b.audience as Partial<Audience>, audienceSources: b.audienceSources, creator: b.creator }) };
  });
}

// ---------- audience (LLM parts; the Apify pull is platform-agent's) ----------

/** POST /api/audience/screenshots  body: { images: [{ name, mime, bytesBase64 }] } -> { audience: Partial<Audience> } */
export function screenshotsRoute(body: unknown): Promise<ApiResult<{ audience: Partial<Audience> }>> {
  return run(async () => {
    const b = Bodies.screenshots.parse(body);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "firstdollar-insights-"));
    try {
      const paths = b.images.map((img, i) => {
        const ext = img.mime.includes("png") ? ".png" : img.mime.includes("webp") ? ".webp" : ".jpg";
        const p = path.join(dir, `insights-${i}${ext}`);
        fs.writeFileSync(p, Buffer.from(img.bytesBase64, "base64"));
        return p;
      });
      return { audience: await readInsightsScreenshots(paths) };
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}

/** POST /api/audience/segments  body: { profile } -> { segments } (shares are estimates for the creator to confirm) */
export function segmentsRoute(body: unknown): Promise<ApiResult<{ segments: Segment[] }>> {
  return run(async () => ({ segments: await proposeSegments(Bodies.segments.parse(body).profile as ProfileInput) }));
}

// ---------- questionnaire ----------

/** POST /api/ask/:creatorId/start  body: { profile, relationship, topic? } -> { session, question } */
export function askStartRoute(creatorId: string, body: unknown): Promise<ApiResult<{ session: AudienceSession; question: string }>> {
  return run(() => {
    const b = Bodies.askStart.parse(body);
    const session = startAudience(b.profile as ProfileInput, b.relationship, { creatorId, topic: b.topic });
    return { session, question: session.turns[0].text };
  });
}

/** POST /api/ask/:creatorId/turn  body: { profile, session, answer } -> { session, nextQuestion } */
export function askTurnRoute(creatorId: string, body: unknown): Promise<ApiResult<{ session: AudienceSession; nextQuestion: string | null }>> {
  return run(async () => {
    const b = Bodies.askTurn.parse(body);
    sameCreator(creatorId, b.session);
    return audienceTurn(b.profile as ProfileInput, b.session, b.answer);
  });
}

/** POST /api/ask/:creatorId/submit  body: { profile, session, consent } -> { response | null }. Saved to ai/.store when consented. */
export function askSubmitRoute(creatorId: string, body: unknown): Promise<ApiResult<{ response: FirstDollarResponse | null }>> {
  return run(async () => {
    const b = Bodies.askSubmit.parse(body);
    sameCreator(creatorId, b.session);
    const response = await extractResponse(b.profile as ProfileInput, b.session, b.consent);
    if (response) saveResponse(response);
    return { response };
  });
}

// ---------- recommendation ----------

/**
 * POST /api/recommend  body: { profile, applyStoredResponses?: creatorId } -> Recommendation
 * 400 with { problems, questions } when the creator must answer something first.
 */
export function recommendRoute(body: unknown): Promise<ApiResult<Recommendation & { responseChanges: string[] }>> {
  return run(async () => {
    const b = Bodies.recommend.parse(body);
    let profile = b.profile as ProfileInput;
    let responseChanges: string[] = [];
    if (b.applyStoredResponses) {
      const applied = applyResponses(profile, listResponses(b.applyStoredResponses));
      profile = applied.profile;
      responseChanges = applied.changes;
    }
    return { ...(await recommendOne(profile)), responseChanges };
  });
}

/**
 * POST /api/recommend/top3  body: { profile, applyStoredResponses?: creatorId } -> RecommendResult
 * 400 with { problems, questions } when the creator must answer something first.
 */
export function recommendTop3Route(body: unknown): Promise<ApiResult<RecommendResult & { responseChanges: string[] }>> {
  return run(async () => {
    const b = Bodies.recommend.parse(body);
    let profile = b.profile as ProfileInput;
    let responseChanges: string[] = [];
    if (b.applyStoredResponses) {
      const applied = applyResponses(profile, listResponses(b.applyStoredResponses));
      profile = applied.profile;
      responseChanges = applied.changes;
    }
    return { ...(await recommendTop3(profile)), responseChanges };
  });
}
