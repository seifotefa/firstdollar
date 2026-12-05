import { ApifyError, ScrapeError, scrapeSocial } from "@/lib/socials/scrape";
import { SOCIAL_PLATFORMS, parseHandle, type SocialPlatform } from "@/lib/socials/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Apify sync runs take 10–60 s; LinkedIn and X can run longer.
export const maxDuration = 180;

/**
 * POST /api/socials  { platform, handle }  →  SocialProfile
 * One platform per call so the screen can show each one as it lands.
 */
export async function POST(req: Request) {
  let body: { platform?: string; handle?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Send JSON: { platform, handle }" }, { status: 400 });
  }

  const platform = body.platform as SocialPlatform;
  if (!SOCIAL_PLATFORMS.includes(platform)) {
    return Response.json({ error: `platform must be one of ${SOCIAL_PLATFORMS.join(", ")}` }, { status: 400 });
  }
  const handle = parseHandle(platform, body.handle ?? "");
  if (!handle) return Response.json({ error: "That doesn't look like a handle or profile link." }, { status: 400 });

  try {
    const profile = await scrapeSocial(platform, handle);
    return Response.json(profile);
  } catch (err) {
    if (err instanceof ScrapeError || err instanceof ApifyError) {
      console.error(`[socials] ${platform}:${handle}`, err.message);
      // Don't leak config details to the browser.
      const message =
        err instanceof ScrapeError
          ? err.message
          : err.status === 500
            ? "Audience pull isn't set up on this server yet (no Apify token)."
            : "The scraper failed. Try again in a minute.";
      return Response.json({ error: message }, { status: err.status });
    }
    console.error(`[socials] ${platform}:${handle}`, err);
    const timeout = err instanceof Error && err.name === "TimeoutError";
    return Response.json(
      { error: timeout ? "That took too long. Try again." : "Something went wrong pulling that account." },
      { status: timeout ? 504 : 500 },
    );
  }
}
