import { recordOpen, stageForm } from "@/lib/ask/store";
import snapshot from "@/lib/demo/seif.demo.json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /qr  →  302 to the stage form (/ask/:id)
 * The fixed link for the deck's QR code: always the live demo form, whichever browser loaded the demo.
 * Relative redirect, so it stays on the host the phone came in on.
 */
export async function GET() {
  const rootId = (snapshot.state as { profile?: { ask?: { form_id?: string } | null } } | null)?.profile?.ask?.form_id;
  if (!rootId) return new Response(null, { status: 302, headers: { Location: "/ask/missing", "Cache-Control": "no-store" } });
  const { id } = await stageForm(snapshot.forms ?? [], rootId);
  await recordOpen(id);
  return new Response(null, { status: 302, headers: { Location: `/ask/${id}`, "Cache-Control": "no-store" } });
}
