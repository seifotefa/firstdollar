import { recordOpen } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/forms/:id/go  →  302 to /ask/:id
 * The link creators share. Counts the open, then sends the person to the form.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await recordOpen(id);
  // Relative, so it stays on the public host behind a proxy (req.url is the container's 0.0.0.0:PORT).
  const to = found ? `/ask/${encodeURIComponent(id)}` : "/ask/missing";
  return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });
}
