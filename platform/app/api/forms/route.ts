import { sanitizePitch, sanitizeQuestions } from "@/lib/ask/questions";
import { createForm } from "@/lib/ask/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/forms  { creator_name, questions, reach_target?, pitch?, demo? }  →  { id, secret, share_path }
 * demo: true marks a live crowd demo form (a note at the top of the form, see /crowd).
 * share_path goes through /api/forms/:id/go, which counts the open and
 * redirects to the public form at /ask/:id. Keep `secret`: it reads the answers.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { creator_name?: unknown; questions?: unknown; reach_target?: unknown; pitch?: unknown; demo?: unknown };
  const name = typeof body.creator_name === "string" ? body.creator_name : "";
  const target = typeof body.reach_target === "string" ? body.reach_target.trim().slice(0, 80) : null;
  const { form, secret } = await createForm(name, sanitizeQuestions(body.questions, { cold: body.demo === true }), target || null, sanitizePitch(body.pitch), body.demo === true);
  return Response.json({ id: form.id, secret, share_path: `/api/forms/${form.id}/go` }, { status: 201 });
}
