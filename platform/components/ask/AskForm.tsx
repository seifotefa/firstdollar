"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Logo } from "@/components/shell/Logo";
import { LIMITS, type Choices, type PublicForm } from "@/lib/ask/form";
import type { Question } from "@/lib/ask/questions";

const MAX_PICKS: Partial<Record<Question["kind"], number>> = { traits: 3 };

/**
 * The public form a creator's friends, family and followers fill in.
 * One multiple-choice question per screen, generated for this creator;
 * single answers move on by themselves. A last, optional screen for a line
 * about the creator.
 */
export function AskForm({ form }: { form: PublicForm | null }) {
  const [step, setStep] = useState(-1);
  const [choices, setChoices] = useState<Choices>({});
  const [vouch, setVouch] = useState("");
  const [vouchPublic, setVouchPublic] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!form) {
    return (
      <Shell>
        <h1 className="display text-[36px] leading-none">This link doesn&apos;t work any more.</h1>
        <p className="mt-4 text-[15px] text-muted">Ask the person who sent it for a new one.</p>
      </Shell>
    );
  }

  const name = form.creator_first_name;
  const qs = form.questions;
  const total = qs.length + 1; // + the last, optional screen
  const next = () => setStep((s) => Math.min(s + 1, total - 1));
  const back = () => setStep((s) => Math.max(s - 1, -1));

  async function submit() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/forms/${form!.id}/responses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choices, vouch, vouch_public: vouchPublic, first_name: firstName }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "That didn't send. Try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't send. Try again.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <Shell>
        <span className="cut-sm grid size-14 place-items-center bg-ink text-white">
          <Check className="size-6" strokeWidth={3} />
        </span>
        <h1 className="display mt-8 text-[40px] leading-[0.95]">Sent. Thank you.</h1>
        <p className="mt-4 text-[16px] leading-7 text-muted">
          {name} will see your answers. You&apos;ve helped them pick the first thing to make.
        </p>
      </Shell>
    );
  }

  if (step === -1) {
    return (
      <Shell>
        <p className="eyebrow">{name} asked for your help</p>
        <h1 className="display mt-4 text-[44px] leading-[0.92]">What should {name} make first?</h1>
        <p className="mt-5 text-[16px] leading-7 text-muted">
          {name} is working out the first thing to sell online. {qs.length} quick questions, all taps, about a minute.
          Your answers go only to {name}.
        </p>
        <button type="button" onClick={next} className="btn btn-primary mt-10 h-14 w-full text-[16px]">
          Start
          <ArrowRight className="size-4" strokeWidth={2.5} />
        </button>
      </Shell>
    );
  }

  const q: Question | undefined = qs[step];
  const picked = q ? (choices[q.id] ?? []) : [];

  function pick(optId: string) {
    if (!q) return;
    if (!q.multi) {
      setChoices((c) => ({ ...c, [q.id]: [optId] }));
      setTimeout(next, 180);
      return;
    }
    setChoices((c) => {
      const cur = c[q.id] ?? [];
      if (cur.includes(optId)) return { ...c, [q.id]: cur.filter((x) => x !== optId) };
      if (optId === "none") return { ...c, [q.id]: ["none"] };
      const max = MAX_PICKS[q.kind] ?? Infinity;
      const without = cur.filter((x) => x !== "none");
      return { ...c, [q.id]: without.length >= max ? without : [...without, optId] };
    });
  }

  return (
    <Shell
      top={
        <div className="flex items-center gap-3">
          <button type="button" onClick={back} aria-label="Back" className="-ml-2 grid size-9 place-items-center hover:bg-hover">
            <ArrowLeft className="size-4" strokeWidth={2.5} />
          </button>
          <div className="h-1.5 flex-1 bg-line">
            <div className="h-full bg-ink transition-[width] duration-300" style={{ width: `${((step + 1) / total) * 100}%` }} />
          </div>
          <span className="font-mono text-[12px] tabular-nums">
            {step + 1}/{total}
          </span>
        </div>
      }
    >
      {q ? (
        <div key={q.id} className="animate-rise">
          <Title>{q.title}</Title>
          {q.hint && <p className="mt-3 text-[15px] text-muted">{q.hint}</p>}
          <div className={`mt-6 ${q.kind === "price" || q.kind === "share" ? "grid grid-cols-2 gap-2" : "space-y-2"}`}>
            {q.options.map((o) => (
              <Choice
                key={o.id}
                selected={picked.includes(o.id)}
                multi={q.multi}
                onClick={() => pick(o.id)}
                label={o.label}
                hint={o.hint}
              />
            ))}
          </div>
          <div className="mt-8 flex items-center justify-between">
            {q.kind !== "tie" ? (
              <button type="button" onClick={next} className="eyebrow hover:text-ink">
                Skip
              </button>
            ) : (
              <span />
            )}
            {q.multi && (
              <button type="button" onClick={next} disabled={!picked.length} className="btn btn-primary h-12 px-6 text-[15px]">
                Next
                <ArrowRight className="size-4" strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div key="vouch" className="animate-rise">
          <Title>Last one: a line about {name}?</Title>
          <p className="mt-3 text-[15px] text-muted">Optional. Something a stranger should hear.</p>
          <textarea
            value={vouch}
            maxLength={LIMITS.vouch}
            onChange={(e) => setVouch(e.target.value)}
            rows={3}
            placeholder={`e.g. ${name} is the most disciplined person I know.`}
            className="mt-6 w-full resize-none bg-sidebar px-4 py-3.5 text-[16px] leading-7 shadow-[inset_0_0_0_1px_var(--color-line)] outline-none placeholder:text-faint focus:shadow-frame focus-visible:outline-none"
          />
          <input
            value={firstName}
            maxLength={LIMITS.first_name}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="Your first name (optional)"
            autoComplete="given-name"
            className="mt-3 h-12 w-full border-b-[1.5px] border-line bg-transparent text-[16px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none"
          />
          {vouch.trim() && (
            <label className="mt-5 flex cursor-pointer items-start gap-3 text-[15px] leading-6">
              <input
                type="checkbox"
                checked={vouchPublic}
                onChange={(e) => setVouchPublic(e.target.checked)}
                className="mt-1 size-4 accent-[var(--color-ink)]"
              />
              <span>{name} can show this on their product page{firstName.trim() ? " with my first name" : ""}.</span>
            </label>
          )}
          {error && <p className="mt-6 text-[14px] font-medium text-danger">{error}</p>}
          <button type="button" onClick={submit} disabled={sending} className="btn btn-primary mt-8 h-14 w-full text-[16px]">
            {sending ? "Sending…" : `Send to ${name}`}
          </button>
        </div>
      )}
    </Shell>
  );
}

function Shell({ children, top }: { children: ReactNode; top?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col px-6 pt-6 pb-10">
      <div className="flex items-center justify-between">
        <Logo height={30} />
        <span className="eyebrow">First Dollar</span>
      </div>
      <div className="mt-6 min-h-6">{top}</div>
      <div className="flex flex-1 flex-col justify-center py-8">
        <div>{children}</div>
      </div>
      <p className="text-center text-[12px] text-faint">Answers go only to the person who sent this link.</p>
    </main>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h1 className="display text-[30px] leading-[1.04]">{children}</h1>;
}

function Choice({
  selected,
  multi,
  onClick,
  label,
  hint,
}: {
  selected: boolean;
  multi?: boolean;
  onClick: () => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex min-h-14 w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors ${
        selected ? "cut-sm bg-ink text-white" : "shadow-[inset_0_0_0_1.5px_var(--color-line)] hover:shadow-frame"
      }`}
    >
      <span>
        <span className="block text-[16px] font-bold">{label}</span>
        {hint && <span className={`mt-0.5 block text-[13px] ${selected ? "text-white/60" : "text-muted"}`}>{hint}</span>}
      </span>
      {multi ? (
        <span
          className={`grid size-5 shrink-0 place-items-center ${selected ? "bg-white text-ink" : "shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]"}`}
        >
          {selected && <Check className="size-3.5" strokeWidth={3} />}
        </span>
      ) : (
        selected && <Check className="size-4 shrink-0" strokeWidth={3} />
      )}
    </button>
  );
}
