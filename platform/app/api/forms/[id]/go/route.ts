import { recordOpen } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/forms/:id/go  →  302 to /ask/:id
 * The link creators share. Counts the open, then sends the person to the form.
 * The redirect is relative, so it stays on whatever host and scheme the person
 * came in on (a tunnel's https URL, not the http://localhost:3000 behind it).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await recordOpen(id);
  return new Response(null, { status: 302, headers: { Location: found ? `/ask/${id}` : "/ask/missing", "Cache-Control": "no-store" } });
}
