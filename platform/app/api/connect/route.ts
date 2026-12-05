import { configured, originOf, redirectUri } from "@/lib/connect/providers.server";
import { SOCIAL_PLATFORMS } from "@/lib/socials/types";

export const dynamic = "force-dynamic";

/** GET /api/connect → which platforms can sign in here, and the redirect URI each app must allow. */
export function GET(req: Request) {
  const origin = originOf(req);
  return Response.json(
    Object.fromEntries(SOCIAL_PLATFORMS.map((p) => [p, { ready: configured(p), redirect_uri: redirectUri(origin, p) }])),
  );
}
