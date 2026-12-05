import { toResponse, voiceUploadRoute } from "@firstdollar/ai/voice/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** POST /api/voice/upload { state, kind, files } → { state, spoken }. Used for Insights screenshots; résumés go through /api/resume. */
export const POST = async (req: Request) => toResponse(await voiceUploadRoute(await req.json()));
