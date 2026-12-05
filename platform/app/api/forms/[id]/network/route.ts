import { getNetwork } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/forms/:id/network  with header x-form-secret  →  { nodes } */
export async function GET(req: Request, { params }: Ctx) {
  const view = await getNetwork((await params).id, req.headers.get("x-form-secret") ?? "");
  if (!view) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
