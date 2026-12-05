import { toResponse, voiceStateLoadRoute, voiceStateSaveRoute } from "@firstdollar/ai/voice/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Voice session save/resume (file store under ai/.store/voice until real storage exists). */
export const POST = async (req: Request) => toResponse(await voiceStateSaveRoute(await req.json()));
export const GET = async (req: Request) =>
  toResponse(await voiceStateLoadRoute(new URL(req.url).searchParams.get("sessionId") ?? ""));
