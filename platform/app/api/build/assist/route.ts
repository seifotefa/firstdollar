import { NextResponse } from "next/server";
import type { AssistAction, AssistRequest } from "@/lib/build/assist";
import { assist } from "@/lib/build/assist.server";

export const runtime = "nodejs";
export const maxDuration = 120;

const ACTIONS: AssistAction[] = [
  "tighten", "concrete", "expand", "simplify", "fix", "continue", "custom", "questions", "draft", "autofill", "review", "outline", "options",
];

/** POST AssistRequest -> AssistResponse. The editor's AI help (step 4). */
export async function POST(req: Request) {
  let body: AssistRequest;
  try {
    body = (await req.json()) as AssistRequest;
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  if (!ACTIONS.includes(body?.action)) return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  if (!body.product?.name) return NextResponse.json({ error: "Missing product." }, { status: 400 });
  const needsSelection = ["tighten", "concrete", "expand", "simplify", "fix"].includes(body.action);
  if (needsSelection && !body.selection?.trim()) return NextResponse.json({ error: "Select some text first." }, { status: 400 });
  if (body.action === "custom" && !body.instruction?.trim()) return NextResponse.json({ error: "Say what you want." }, { status: 400 });
  if (body.action === "draft" && !body.answers?.some((a) => a.a.trim())) {
    return NextResponse.json({ error: "Answer at least one question first." }, { status: 400 });
  }

  const out = await assist(body);
  if (!out) return NextResponse.json({ error: "The assistant didn't answer. Try again." }, { status: 502 });
  return NextResponse.json(out);
}
