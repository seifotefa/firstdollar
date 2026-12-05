import { sanitizePitch } from "@/lib/ask/questions";
import { setPitch } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/forms/:id/pitch  { pitch } with x-form-secret. Facts for the later hops. */
export async function POST(req: Request, { params }: Ctx) {
  const pitch = sanitizePitch(await req.json().catch(() => null));
  if (!pitch) return Response.json({ error: "Nothing to save." }, { status: 400 });
  const ok = await setPitch((await params).id, req.headers.get("x-form-secret") ?? "", pitch);
  if (!ok) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ ok: true });
}
