/**
 * Minimal Apify client (server only). Runs an actor synchronously and returns
 * its dataset items. The token comes from APIFY_API_TOKEN in platform/.env.local
 * and is sent as a header, never in the URL.
 */

const BASE = "https://api.apify.com/v2";

export class ApifyError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function runActor<T = Record<string, unknown>>(
  actorId: string,
  input: Record<string, unknown>,
  { timeoutSecs = 120, maxItems }: { timeoutSecs?: number; maxItems?: number } = {},
): Promise<T[]> {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) throw new ApifyError("APIFY_API_TOKEN is not set in platform/.env.local", 500);

  const params = new URLSearchParams({ timeout: String(timeoutSecs), clean: "true" });
  if (maxItems) params.set("maxItems", String(maxItems));
  const url = `${BASE}/acts/${actorId.replace("/", "~")}/run-sync-get-dataset-items?${params}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout((timeoutSecs + 15) * 1000),
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detail = body.error?.message ?? detail;
    } catch {
      /* not JSON */
    }
    throw new ApifyError(`Apify ${actorId} failed (${res.status}): ${detail}`, res.status === 408 ? 504 : 502);
  }

  const items = (await res.json()) as unknown;
  return Array.isArray(items) ? (items as T[]) : [];
}
