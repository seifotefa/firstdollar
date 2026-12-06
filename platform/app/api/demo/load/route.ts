import { cloneForms } from "@/lib/ask/store";
import snapshot from "@/lib/demo/seif.demo.json";
import seif from "@/lib/demo/seif.profile.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ask = { form_id: string; secret: string; share_path: string; responses?: { form_id?: string }[] };
type Run = { ran_at?: string } | null;

/**
 * POST /api/demo/load  →  { state, voice }
 * Copies the snapshot's forms (Seif's network, sample answers) to new ids on this server, points
 * the state at the copy, and hands it back for the browser to load. Each load is its own form and
 * QR code, so judging, rehearsals and tests on the live site never share answers.
 * Before a snapshot is saved: Seif's profile alone (socials included), step 1 done.
 */
export async function POST() {
  if (!snapshot.state) {
    const state = { profile: { ...seif, model_run: null }, completed: ["about"], chat: [], demo: false };
    return Response.json({ state, voice: null, forms: 0, saved_at: null });
  }
  const map = await cloneForms(snapshot.forms ?? []);
  const state = structuredClone(snapshot.state) as { profile: { ask?: Ask | null; model_run?: Run } };
  // The saved run is "now" for this demo: /crowd shows how long ago the model ran.
  if (state.profile.model_run) state.profile.model_run.ran_at = new Date().toISOString();
  const ask = state.profile.ask;
  const copy = ask ? map.get(ask.form_id) : undefined;
  if (ask && copy) {
    ask.form_id = copy.id;
    ask.secret = copy.secret;
    ask.share_path = `/api/forms/${copy.id}/go`;
    for (const r of ask.responses ?? []) r.form_id = copy.id;
  }
  return Response.json({ state, voice: snapshot.voice ?? null, forms: map.size, saved_at: snapshot.saved_at });
}
