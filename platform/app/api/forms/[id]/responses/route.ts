import { parseAnswers } from "@/lib/ask/form";
import { addResponse, getOwnerView, getPublicForm } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/forms/:id/responses  (from the public form)  →  { ok: true } */
export async function POST(req: Request, { params }: Ctx) {
  const id = (await params).id;
  const form = await getPublicForm(id);
  if (!form) return Response.json({ error: "This link doesn't work any more." }, { status: 404 });
  const parsed = parseAnswers(await req.json().catch(() => null), form.questions, {
    // The live crowd form (a demo form the creator shared themselves): the room are strangers.
    cold: form.demo === true && (form.degree ?? 1) === 1,
  });
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  try {
    const saved = await addResponse(id, parsed.answers);
    if (!saved) return Response.json({ error: "This link doesn't work any more." }, { status: 404 });
    return Response.json({ ok: true, id: saved.id }, { status: 201 });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't save that." }, { status: 409 });
  }
}

/** GET /api/forms/:id/responses  with header x-form-secret  →  { opens, responses, questions }. Creator only. */
export async function GET(req: Request, { params }: Ctx) {
  const view = await getOwnerView((await params).id, req.headers.get("x-form-secret") ?? "");
  if (!view) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
