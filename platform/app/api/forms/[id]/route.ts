import { getPublicForm } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/forms/:id  →  { id, creator_first_name, created_at, questions }. Public: nothing private in it. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const form = await getPublicForm((await params).id);
  return form ? Response.json(form) : Response.json({ error: "This link doesn't work any more." }, { status: 404 });
}
