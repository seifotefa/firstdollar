export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 140;

const MODEL_API_URL = process.env.MODEL_API_URL || "http://localhost:8787";

/**
 * POST /api/model/run  body: a model profile  →  { result, engine_ms }
 * Proxies Tave's model API (POST /run, seed 42) so the browser never needs to
 * reach port 8787 directly (phones on the venue wifi can't).
 * 400 { problems } when the model rejects the profile; 503 when it isn't running.
 */
export async function POST(req: Request) {
  const body = await req.text();
  const started = performance.now();
  let res: Response;
  try {
    // ai_assisted=1: step 4 builds the product with AI, so the model counts AI-drafted hours.
    res = await fetch(`${MODEL_API_URL}/run?seed=42&rank_by=p_sale&ai_assisted=1`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(130_000),
      cache: "no-store",
    });
  } catch {
    return Response.json(
      { error: "The model isn't running. Start it from the model branch: python -m api.server --port 8787" },
      { status: 503 },
    );
  }
  const engineMs = Math.round(performance.now() - started);
  const out = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status === 400 && out?.error === "invalid_profile") {
    return Response.json({ error: "The model needs a few more things.", problems: out.problems ?? [] }, { status: 400 });
  }
  if (!res.ok || !out) {
    return Response.json({ error: String(out?.message ?? `Model error ${res.status}`) }, { status: 502 });
  }
  return Response.json({ result: out, engine_ms: engineMs });
}
