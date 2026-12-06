import { NextResponse } from "next/server";
import type { AudienceDraftRequest } from "@/lib/launch/audience";
import { draftAudience } from "@/lib/launch/audience.server";

export const runtime = "nodejs";
export const maxDuration = 120;

/** POST AudienceDraftRequest -> AudienceDraft. Who the step 5 product is for. */
export async function POST(req: Request) {
  let body: AudienceDraftRequest;
  try {
    body = (await req.json()) as AudienceDraftRequest;
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }
  if (!body?.product?.name) return NextResponse.json({ error: "Missing product." }, { status: 400 });
  const out = await draftAudience(body);
  if (!out) return NextResponse.json({ error: "The assistant didn't answer. Try again." }, { status: 502 });
  return NextResponse.json(out);
}
