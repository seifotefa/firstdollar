import { toResponse, voiceSignedUrlRoute } from "@firstdollar/ai/voice/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/voice/signed-url → { signedUrl } for the ElevenLabs agent. The API key stays on the server. */
export const GET = async () => toResponse(await voiceSignedUrlRoute());
