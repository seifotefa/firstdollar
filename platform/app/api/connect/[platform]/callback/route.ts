import { exchange, originOf, PROVIDERS } from "@/lib/connect/providers.server";
import { PLATFORM_META, SOCIAL_PLATFORMS, type SocialPlatform } from "@/lib/socials/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180; // the post read after sign-in can take a while

/**
 * GET /api/connect/:platform/callback → swap the code for a token, read the account, and hand the
 * result to the page that opened the popup (postMessage), or back to /profile if there's no opener.
 */
export async function GET(req: Request, { params }: { params: Promise<{ platform: string }> }) {
  const p = (await params).platform as SocialPlatform;
  if (!SOCIAL_PLATFORMS.includes(p)) return new Response("Unknown platform", { status: 404 });
  const origin = originOf(req);
  const url = new URL(req.url);
  const cookie = req.headers.get("cookie")?.match(new RegExp(`fd_connect_${p}=([^;]+)`))?.[1];
  const saved = cookie ? (JSON.parse(decodeURIComponent(cookie)) as { state: string; verifier: string | null }) : null;

  let message: Record<string, unknown>;
  try {
    const denied = url.searchParams.get("error_description") ?? url.searchParams.get("error");
    if (denied) throw new Error(`${PLATFORM_META[p].label} said: ${denied}`);
    const code = url.searchParams.get("code");
    if (!code || !saved || saved.state !== url.searchParams.get("state")) throw new Error("The sign-in expired. Try Connect again.");
    const token = await exchange(p, origin, code, saved.verifier);
    message = { type: "firstdollar:connect", platform: p, profile: await PROVIDERS[p].profile(token) };
  } catch (err) {
    console.error(`[connect] ${p}`, err);
    const text = err instanceof Error && !/\d{3}:/.test(err.message) ? err.message : `Couldn't read your ${PLATFORM_META[p].label} account. Try again.`;
    message = { type: "firstdollar:connect", platform: p, error: text };
  }

  const json = JSON.stringify(message).replace(/</g, "\\u003c");
  const html = `<!doctype html><meta charset="utf-8"><title>Connecting…</title>
<body style="font:15px system-ui;display:grid;place-items:center;height:90vh;color:#111">Connected. You can close this window.
<script>
const m = ${json};
if (window.opener) { window.opener.postMessage(m, ${JSON.stringify(origin)}); window.close(); }
else { location.replace("/profile#connect=" + encodeURIComponent(JSON.stringify(m))); }
</script></body>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Set-Cookie": `fd_connect_${p}=; Path=/api/connect/${p}; Max-Age=0` },
  });
}
