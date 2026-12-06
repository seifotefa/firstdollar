"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, CornerDownLeft, Loader2, Pencil, Plus, RefreshCw } from "lucide-react";
import { creatorContext } from "@/lib/build/context";
import type { AudienceBrief as Brief, AudienceDraft, AudienceDraftRequest } from "@/lib/launch/audience";
import { reachTarget } from "@/lib/ask/questions";
import type { Ticket } from "@/lib/model/result";
import { useProfile } from "@/lib/profile/store";

type ListKey = "where" | "pains" | "objections";

const STEPS: { key: "who" | ListKey; ask: string; hint: string }[] = [
  { key: "who", ask: "Is this who you're selling to?", hint: "Fix anything that's off. Every post is written to this person." },
  { key: "where", ask: "Where do they spend time online?", hint: "Keep the ones that are right. Add any we missed." },
  { key: "pains", ask: "What are they stuck on right now?", hint: "Your posts open with these." },
  { key: "objections", ask: "What would stop them from buying?", hint: "Your posts answer these before they're asked." },
];

/**
 * Who this product is for. The assistant drafts a brief; the creator confirms it one question at a
 * time; launch posts are then written to it. Shown above the launch plan on step 5.
 */
export function AudienceBrief({ product, ticket }: { product: string; ticket: Ticket }) {
  const { profile, patchProfile } = useProfile();
  const saved = profile.audience_brief?.product === product ? profile.audience_brief : null;
  const [draft, setDraft] = useState<Brief | null>(saved);
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(!saved?.confirmed);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function generate() {
    setLoading(true);
    setError(null);
    try {
      const c = creatorContext(profile);
      const req: AudienceDraftRequest = {
        product: { name: product, type: ticket.type, price: ticket.price ?? null, target_segment: ticket.target_segment ?? null, thesis: ticket.thesis ?? null },
        creator: { name: c.name, occupation: c.occupation, interview: c.interview, vouches: c.vouches },
        reach_target: reachTarget(profile),
      };
      const res = await fetch("/api/launch/audience", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
      const body = (await res.json()) as AudienceDraft | { error: string };
      if (!res.ok || "error" in body) throw new Error("error" in body ? body.error : "The assistant didn't answer.");
      const next: Brief = { ...body, product, confirmed: false, created_at: new Date().toISOString() };
      setDraft(next);
      setStep(0);
      setEditing(true);
      patchProfile({ audience_brief: next });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (saved || started.current) return;
    started.current = true;
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  if (loading || (!draft && !error)) {
    return (
      <Shell>
        <div className="flex items-center gap-2.5 text-[15px] font-semibold">
          <Loader2 className="size-4 animate-spin" /> Reading who {product} is for…
        </div>
        <p className="mt-2 text-[13px] text-muted">From your interview, the model&apos;s pick and what your friends said. About 15 seconds.</p>
      </Shell>
    );
  }
  if (!draft) {
    return (
      <Shell>
        <p className="text-[14px] text-danger">{error}</p>
        <button type="button" onClick={generate} className="btn btn-secondary btn-sm mt-3">
          <RefreshCw className="size-3.5" strokeWidth={2.25} /> Try again
        </button>
      </Shell>
    );
  }

  const update = (patch: Partial<Brief>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const finish = () => {
    const done = { ...draft, confirmed: true };
    setDraft(done);
    patchProfile({ audience_brief: done });
    setEditing(false);
  };

  if (!editing) return <Summary brief={draft} onEdit={() => { setStep(0); setEditing(true); }} onRedo={generate} />;

  const q = STEPS[step];
  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : finish());
  return (
    <Shell>
      <div className="flex items-center justify-between">
        <p className="eyebrow">Who this is for · {step + 1} of {STEPS.length}</p>
        <div className="flex gap-1">
          {STEPS.map((s, i) => (
            <span key={s.key} className={`h-1 w-6 ${i <= step ? "bg-ink" : "bg-line"}`} />
          ))}
        </div>
      </div>
      <div key={q.key} className="animate-rise">
        <h2 className="mt-5 text-[24px] leading-[1.25] font-semibold tracking-[-0.02em] sm:text-[28px]">{q.ask}</h2>
        <p className="mt-1.5 text-[13px] text-muted">{q.hint}</p>
        {q.key === "who" ? (
          <WhoField value={draft.who} onChange={(who) => update({ who })} onEnter={next} />
        ) : (
          <Chips items={draft[q.key]} onChange={(items) => update({ [q.key]: items } as Partial<Brief>)} />
        )}
      </div>
      <div className="mt-6 flex items-center gap-3">
        <button type="button" onClick={next} disabled={q.key === "who" ? !draft.who.trim() : !draft[q.key].length} className="btn btn-primary btn-sm">
          {step < STEPS.length - 1 ? (
            <>
              OK <Check className="size-3.5" strokeWidth={2.5} />
            </>
          ) : (
            <>
              That&apos;s them <ArrowRight className="size-3.5" strokeWidth={2.5} />
            </>
          )}
        </button>
        {q.key === "who" && (
          <span className="hidden items-center gap-1 text-[12px] text-muted sm:inline-flex">
            press <strong className="font-semibold text-ink">Enter</strong> <CornerDownLeft className="size-3" />
          </span>
        )}
        {step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)} className="eyebrow ml-auto hover:text-ink">
            Back
          </button>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <section className="mt-10 bg-white px-5 py-6 shadow-frame sm:px-7">{children}</section>;
}

function WhoField({ value, onChange, onEnter }: { value: string; onChange: (v: string) => void; onEnter: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && value.trim()) {
          e.preventDefault();
          onEnter();
        }
      }}
      aria-label="Who they are"
      className="mt-5 block w-full resize-none border-b-2 border-line bg-transparent pb-2 text-[18px] leading-7 outline-none focus:border-ink focus-visible:outline-none"
    />
  );
}

/** Suggestions as toggles: tap to drop one, add your own. */
function Chips({ items, onChange }: { items: string[]; onChange: (items: string[]) => void }) {
  const [all, setAll] = useState(items);
  const [extra, setExtra] = useState("");
  const on = new Set(items);
  const toggle = (x: string) => onChange(on.has(x) ? items.filter((i) => i !== x) : [...items, x]);
  const add = () => {
    const x = extra.trim();
    if (!x) return;
    setAll((a) => (a.includes(x) ? a : [...a, x]));
    if (!on.has(x)) onChange([...items, x]);
    setExtra("");
  };
  return (
    <div className="mt-5">
      <div className="flex flex-wrap gap-2">
        {all.map((x) => (
          <button
            key={x}
            type="button"
            onClick={() => toggle(x)}
            aria-pressed={on.has(x)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-left text-[14px] transition-colors ${
              on.has(x) ? "bg-ink text-white" : "text-muted line-through shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink"
            }`}
          >
            {on.has(x) && <Check className="size-3.5 shrink-0" strokeWidth={2.5} />}
            {x}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2">
        <input
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Add your own"
          className="h-9 min-w-0 flex-1 border-b border-line bg-transparent text-[14px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none"
        />
        <button type="button" onClick={add} disabled={!extra.trim()} className="btn btn-secondary btn-sm" aria-label="Add">
          <Plus className="size-3.5" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}

function Summary({ brief, onEdit, onRedo }: { brief: Brief; onEdit: () => void; onRedo: () => void }) {
  const rows: [string, string[]][] = [
    ["Where they are", brief.where],
    ["Stuck on", brief.pains],
    ["What they say", brief.words],
    ["Would stop them", brief.objections],
  ];
  return (
    <section className="mt-10 bg-white px-5 py-5 shadow-frame sm:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="eyebrow">Who this is for</p>
        <div className="flex gap-4">
          <button type="button" onClick={onEdit} className="eyebrow inline-flex items-center gap-1 hover:text-ink">
            <Pencil className="size-3" strokeWidth={2.5} /> Edit
          </button>
          <button type="button" onClick={onRedo} className="eyebrow inline-flex items-center gap-1 hover:text-ink">
            <RefreshCw className="size-3" strokeWidth={2.5} /> Redo
          </button>
        </div>
      </div>
      <p className="mt-3 text-[16px] leading-6 font-semibold">{brief.who}</p>
      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {rows.map(([label, items]) => (
          <div key={label}>
            <dt className="eyebrow">{label}</dt>
            <dd className="mt-1 text-[13px] leading-5 text-ink-soft">{items.join(" · ")}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
