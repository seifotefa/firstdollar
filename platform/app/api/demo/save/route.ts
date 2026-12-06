import fs from "node:fs/promises";
import path from "node:path";
import { exportTree } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/demo/save  { state, voice }  →  { forms }
 * Local dev only: freezes this browser's journey, plus the forms it points at,
 * into lib/demo/seif.demo.json so "Load Seif's demo" can replay it anywhere.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return Response.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { state?: { profile?: { ask?: { form_id?: string; secret?: string } | null } }; voice?: unknown } | null;
  if (!body?.state?.profile) return Response.json({ error: "No state to save." }, { status: 400 });
  const ask = body.state.profile.ask;
  const forms = ask?.form_id && ask.secret ? ((await exportTree(ask.form_id, ask.secret)) ?? []) : [];
  const snapshot = { saved_at: new Date().toISOString(), state: body.state, voice: body.voice ?? null, forms };
  await fs.writeFile(path.join(process.cwd(), "lib", "demo", "seif.demo.json"), JSON.stringify(snapshot, null, 1) + "\n");
  return Response.json({ forms: forms.length });
}
