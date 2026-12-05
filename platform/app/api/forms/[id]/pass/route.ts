import { passOn } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/forms/:id/pass  { response_id }  →  { share_path, degree } for the next hop. */
export async function POST(req: Request, { params }: Ctx) {
  const body = (await req.json().catch(() => ({}))) as { response_id?: unknown };
  const responseId = typeof body.response_id === "string" ? body.response_id : "";
  const link = await passOn((await params).id, responseId);
  if (!link) return Response.json({ error: "This chain stops here." }, { status: 404 });
  return Response.json(link);
}
