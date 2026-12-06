import { importForms } from "@/lib/ask/store";
import snapshot from "@/lib/demo/seif.demo.json";
import seif from "@/lib/demo/seif.profile.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/demo/load  →  { state, voice }
 * Writes the snapshot's forms (Seif's network) to this server, then hands the
 * browser state back for the client to load. Snapshot: lib/demo/seif.demo.json.
 * Before a snapshot is saved: Seif's profile alone (socials included), step 1 done.
 */
export async function POST() {
  if (!snapshot.state) {
    const state = { profile: { ...seif, model_run: null }, completed: ["about"], chat: [], demo: false };
    return Response.json({ state, voice: null, forms: 0, saved_at: null });
  }
  const forms = await importForms(snapshot.forms ?? []);
  return Response.json({ state: snapshot.state, voice: snapshot.voice ?? null, forms, saved_at: snapshot.saved_at });
}
