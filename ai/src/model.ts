// Client for Tave's model API (model branch: .venv/bin/python -m api.server --port 8787).
import { type ModelResult, ModelResultSchema, type Profile } from "./types";

export const MODEL_API_URL = process.env.MODEL_API_URL || "http://localhost:8787";
export const MODEL_SEED = 42;

export type RankBy = "p_sale" | "ev" | "ev_per_hour" | "sharpe";

export type RunResult =
  | { ok: true; result: ModelResult }
  | { ok: false; problems: string[] } // 400 invalid_profile: fix and resend
  | { ok: false; error: string }; // API down, engine error, timeout

export async function runModel(profile: Profile, opts: { seed?: number; rankBy?: RankBy } = {}): Promise<RunResult> {
  const url = `${MODEL_API_URL}/run?seed=${opts.seed ?? MODEL_SEED}&rank_by=${opts.rankBy ?? "p_sale"}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(profile),
      signal: AbortSignal.timeout(130_000),
    });
  } catch (err) {
    return { ok: false, error: `model API unreachable at ${MODEL_API_URL} (${(err as Error).message}). Start it on the model branch: .venv/bin/python -m api.server --port 8787` };
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status === 400 && body?.error === "invalid_profile") return { ok: false, problems: (body.problems as string[]) ?? [] };
  if (!res.ok || !body) return { ok: false, error: `model API ${res.status}: ${String(body?.message ?? "no body")}` };
  const parsed = ModelResultSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: `unexpected model output shape: ${parsed.error.issues[0]?.message}` };
  return { ok: true, result: parsed.data };
}
