import { toResponse, voiceStepRoute } from "@firstdollar/ai/voice/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** POST /api/voice/step { state, step } → { state, spoken }: extraction, quick wins, and the /run gate before step 3. */
export const POST = async (req: Request) => toResponse(await voiceStepRoute(await req.json()));
