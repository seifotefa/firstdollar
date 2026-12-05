import { recordOpen } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/forms/:id/go  →  302 to /ask/:id
 * The link creators share. Counts the open, then sends the person to the form.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await recordOpen(id);
  const to = new URL(found ? `/ask/${id}` : "/ask/missing", req.url);
  return Response.redirect(to, 302);
}
