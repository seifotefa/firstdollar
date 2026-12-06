import { summarise } from "@/lib/ask/form";
import type { Ticket } from "@/lib/model/result";
import type { ModelProfile } from "@/lib/profile/types";
import type { AssistCreator } from "./assist";
import type { BuildProduct } from "./types";

/** What the assistant may know about the creator: only what they told us. */
export function creatorContext(p: ModelProfile): AssistCreator {
  const experience = (p.experience ?? []).map((e) =>
    [e.title, e.topic && `(${e.topic})`, `${e.start_year}–${e.end_year ?? "now"}`, e.outcomes?.length && `: ${e.outcomes.map((o) => (typeof o === "string" ? o : o.text)).join("; ")}`]
      .filter(Boolean)
      .join(" "),
  );
  const vouches = summarise(p.ask?.responses ?? []).vouches.map((v) => v.text).filter(Boolean).slice(0, 8);
  return {
    name: p.creator?.name,
    occupation: p.creator?.occupation,
    interview: Object.fromEntries(Object.entries(p.interview ?? {}).filter(([, v]) => typeof v === "string" && v.trim())) as Record<string, string>,
    experience,
    vouches,
  };
}

/** The products for build, launch and track: the one the creator chose on step 3 first, then the model's order. */
export function rankedTickets(p: ModelProfile): Ticket[] {
  const chosen = p.model_run?.chosen?.name;
  const at = (t: Ticket) => (t.name === chosen ? 0 : t.rank);
  return [...(p.model_run?.result.tickets ?? [])].sort((a, b) => at(a) - at(b));
}

export const toBuildProduct = (t: Ticket): BuildProduct => ({
  name: t.name,
  type: t.type,
  price: t.price ?? null,
  thesis: t.thesis ?? null,
  target_segment: t.target_segment ?? null,
  rank: t.rank,
});

export type HoursPlan = {
  parts: { part: string; hours: number; ai_cut: number; hours_after_ai: number }[];
  creation_hours: number;
  ai_assisted: boolean;
};

/** The ticket's build plan (hours per part), when the model sent one. */
export function hoursPlan(t: Ticket | undefined): HoursPlan | null {
  const h = t?.hours as HoursPlan | undefined;
  return h && Array.isArray(h.parts) && h.parts.length ? h : null;
}

type JsonNode = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: JsonNode[] };

/** The product's text for other steps: headings marked, writer's notes left out. */
export function buildText(doc: JsonNode | null | undefined): string {
  if (!doc) return "";
  const out: string[] = [];
  const walk = (n: JsonNode): string => (n.type === "note" ? "" : n.text ?? (n.content ?? []).map(walk).join(""));
  for (const block of doc.content ?? []) {
    if (block.type === "note") continue;
    const text = walk(block).trim();
    if (!text) continue;
    out.push(block.type === "heading" ? `## ${text}` : text);
  }
  return out.join("\n");
}
