"use client";

import { useMemo, useState } from "react";
import { Check, LayoutList, Loader2, Sparkles } from "lucide-react";
import type { AssistRequest, AssistResponse } from "@/lib/build/assist";
import { creatorContext, rankedTickets, toBuildProduct } from "@/lib/build/context";
import { formatsFor, sectionsHtml, type Format, type Section } from "@/lib/build/formats";
import type { BuildDoc } from "@/lib/build/types";
import { money, pct } from "@/lib/model/format";
import { PRODUCT_TYPES } from "@/lib/model/input";
import { useProfile } from "@/lib/profile/store";

const typeLabel = (t: string) => PRODUCT_TYPES.find((p) => p.value === t)?.label ?? t;

/** Pick the product and its format, then start from a structure or an AI plan. */
export function Setup() {
  const { profile, patchProfile } = useProfile();
  const tickets = useMemo(() => rankedTickets(profile), [profile]);
  const [rank, setRank] = useState(tickets[0]?.rank ?? 1);
  const [others, setOthers] = useState(false);
  const ticket = tickets.find((t) => t.rank === rank) ?? tickets[0];
  const formats = useMemo(() => formatsFor(ticket.type), [ticket.type]);
  const [formatId, setFormatId] = useState(formats[0].id);
  const format = formats.find((f) => f.id === formatId) ?? formats[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function create(sections: Section[], startedFrom: BuildDoc["started_from"]) {
    const now = new Date().toISOString();
    const build: BuildDoc = {
      product: toBuildProduct(ticket),
      format: format.id,
      cover: { title: ticket.name, subtitle: "", author: profile.creator?.name ?? "" },
      doc: null,
      initial_html: sectionsHtml(sections),
      started_from: startedFrom,
      created_at: now,
      updated_at: now,
    };
    patchProfile({ build });
  }

  async function plan() {
    setBusy(true);
    setError(null);
    const req: AssistRequest = {
      action: "outline",
      product: {
        name: ticket.name,
        type: ticket.type,
        format: format.deliverable,
        price: ticket.price ?? null,
        thesis: ticket.thesis,
        target_segment: ticket.target_segment,
      },
      creator: creatorContext(profile),
      outline: format.sections(ticket.name).map((s) => s.heading),
    };
    try {
      const res = await fetch("/api/build/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
      const body = (await res.json()) as AssistResponse | { error: string };
      if (!res.ok || !("kind" in body) || body.kind !== "outline") throw new Error("error" in body ? body.error : "No plan came back.");
      create(body.sections, "outline");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[820px] px-6 pt-12 pb-24">
      <p className="eyebrow">You&apos;re building</p>
      <h1 className="display mt-3 text-[40px] leading-[0.95] sm:text-[52px]">{ticket.name}</h1>
      <p className="mt-3 font-mono text-[13px] text-muted">
        {typeLabel(ticket.type)} · {money(ticket.price)} · {pct(ticket.p_at_least_one_sale)} chance of a first sale
      </p>

      {tickets.length > 1 && (
        <div className="mt-4">
          <button type="button" onClick={() => setOthers((o) => !o)} className="eyebrow hover:text-ink">
            {others ? "Keep the model's pick" : "Build a different idea"}
          </button>
          {others && (
            <ul className="mt-3 animate-rise border-t border-line">
              {tickets.map((t) => (
                <li key={t.rank}>
                  <button
                    type="button"
                    onClick={() => {
                      setRank(t.rank);
                      setFormatId(formatsFor(t.type)[0].id);
                      setOthers(false);
                    }}
                    className="flex w-full items-center gap-4 border-b border-line py-3 text-left hover:bg-hover"
                  >
                    <span className="w-6 font-mono text-[12px] text-faint">#{t.rank}</span>
                    <span className="flex-1 text-[14px] font-semibold">{t.name}</span>
                    <span className="font-mono text-[12px] text-muted">{pct(t.p_at_least_one_sale)}</span>
                    {t.rank === rank && <Check className="size-4" strokeWidth={2.5} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <p className="eyebrow mt-12 mb-4">What you&apos;ll make</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {formats.map((f, i) => (
          <FormatCard key={f.id} format={f} best={i === 0 && f.types.includes(ticket.type)} selected={f.id === format.id} onSelect={() => setFormatId(f.id)} />
        ))}
      </div>

      <p className="eyebrow mt-12 mb-4">How to start</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => create(format.sections(ticket.name), "template")}
          className="group shadow-frame p-5 text-left transition-colors hover:bg-ink hover:text-white disabled:opacity-40"
        >
          <LayoutList className="size-5" strokeWidth={2} />
          <p className="mt-4 text-[16px] font-bold">Start from the {format.label} structure</p>
          <p className="mt-1 text-[13px] leading-5 text-muted group-hover:text-white/70">
            {format.sections(ticket.name).length} sections, each with notes on what goes there. Instant.
          </p>
        </button>
        <button type="button" disabled={busy} onClick={plan} className="cut bg-ink p-5 text-left text-white transition-opacity hover:opacity-90 disabled:opacity-70">
          {busy ? <Loader2 className="size-5 animate-spin" strokeWidth={2} /> : <Sparkles className="size-5" strokeWidth={2} />}
          <p className="mt-4 text-[16px] font-bold">{busy ? "Planning around what you know…" : "Plan it around what you know"}</p>
          <p className="mt-1 text-[13px] leading-5 text-white/60">
            The assistant reads your interview and plans sections only you could write. About 20 seconds.
          </p>
        </button>
      </div>
      {error && <p className="mt-4 text-[14px] text-danger">{error}</p>}

      <p className="mt-10 max-w-[560px] text-[13px] leading-5 text-muted">
        You write it; the assistant edits, asks questions and drafts from your answers. It never makes up facts about you: anything it
        doesn&apos;t know shows up as a red <span className="gap">[ADD: …]</span> for you to fill in.
      </p>
    </div>
  );
}

function FormatCard({ format, best, selected, onSelect }: { format: Format; best: boolean; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`relative p-4 text-left transition-shadow ${selected ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : "shadow-[inset_0_0_0_1px_var(--color-line)] hover:shadow-[inset_0_0_0_1px_var(--color-ink)]"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[15px] font-bold">{format.label}</p>
        {best && <span className="eyebrow bg-ink px-1.5 py-0.5 text-[10px] text-white">Best fit</span>}
        {!best && selected && <Check className="size-4" strokeWidth={2.5} />}
      </div>
      <p className="mt-1 text-[13px] leading-5 text-muted">{format.blurb}</p>
    </button>
  );
}
