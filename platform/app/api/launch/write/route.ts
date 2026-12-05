import { NextResponse } from "next/server";
import { writeLaunch, type LaunchWriteRequest } from "@/lib/launch/write.server";

export const runtime = "nodejs";
export const maxDuration = 180;

/** POST LaunchWriteRequest -> LaunchWriteResponse. Launch-week copy (step 5). */
export async function POST(req: Request) {
  let body: LaunchWriteRequest;
  try {
    body = (await req.json()) as LaunchWriteRequest;
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  if (!body?.product?.name || !Array.isArray(body.tasks) || !["all", "one"].includes(body.mode)) {
    return NextResponse.json({ error: "Missing product or tasks." }, { status: 400 });
  }
  if (body.mode === "one" && !body.task_id) return NextResponse.json({ error: "Which message?" }, { status: 400 });
  const out = await writeLaunch(body);
  if (!out) return NextResponse.json({ error: "The assistant didn't answer. Try again." }, { status: 502 });
  return NextResponse.json(out);
}
