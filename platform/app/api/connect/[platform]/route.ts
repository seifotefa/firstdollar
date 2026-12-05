import { NextResponse } from "next/server";
import { authorizeUrl, configured, originOf } from "@/lib/connect/providers.server";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/socials/types";

export const dynamic = "force-dynamic";

/** GET /api/connect/:platform → off to the platform's sign-in page (opened in a popup). */
export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const p = (await params).platform as SocialPlatform;
  if (!SOCIAL_PLATFORMS.includes(p)) return new Response("Unknown platform", { status: 404 });
  if (!configured(p)) return new Response(`${p} sign-in isn't set up on this server yet.`, { status: 501 });

  const origin = originOf(req);
  const { url, state, verifier } = authorizeUrl(p, origin);
  const res = NextResponse.redirect(url);
  res.cookies.set(`fd_connect_${p}`, JSON.stringify({ state, verifier }), {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https"),
    path: `/api/connect/${p}`,
    maxAge: 600,
  });
  return res;
}
