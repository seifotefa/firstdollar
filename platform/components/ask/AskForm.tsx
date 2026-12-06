"use client";

import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, Copy } from "lucide-react";
import { Logo } from "@/components/shell/Logo";
import { cleanContact, LIMITS, type Choices, type PublicForm } from "@/lib/ask/form";
import type { Question } from "@/lib/ask/questions";

const MAX_PICKS: Partial<Record<Question["kind"], number>> = { traits: 3 };

/** Shown at the top of every screen of a live crowd demo form. */
export const DEMO_NOTE = "This is a live demo. Use a first name or leave it blank.";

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
  const [introNames, setIntroNames] = useState(["", "", ""]);
  const [introContacts, setIntroContacts] = useState(["", "", ""]);
  const [contact, setContact] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [responseId, setResponseId] = useState<string | null>(null);

  if (!form) {
    return (
      <Shell>
        <h1 className="display text-[36px] leading-none">This link doesn&apos;t work any more.</h1>
        <p className="mt-4 text-[15px] text-muted">Ask the person who sent it for a new one.</p>
      </Shell>
    );
  }

  const name = form.creator_first_name;
  const note = form.demo ? DEMO_NOTE : undefined;
  // The live crowd form: the room doesn't know the creator. No vouch, no "how do you know them".
  const cold = form.demo === true && (form.degree ?? 1) === 1 && !form.questions.some((q) => q.kind === "tie");
  const qs = form.questions;
  const total = qs.length + 1; // + the last, optional screen
  const introQ = qs.find((q) => q.kind === "intro");
  const introducing = Boolean(introQ && choices[introQ.id]?.[0] === "introduce");
  const badContact = (v: string) => v.trim() !== "" && !cleanContact(v);
  const contactError =
    badContact(contact) || (introducing && introNames.some((n, i) => n.trim() && badContact(introContacts[i] ?? "")))
      ? "That doesn't look like a phone number or an email."
      : null;
  const next = () => setStep((s) => Math.min(s + 1, total - 1));
  const back = () => setStep((s) => Math.max(s - 1, -1));

  async function submit() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/forms/${form!.id}/responses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          choices,
          vouch,
          vouch_public: vouchPublic,
          first_name: firstName,
          intro_names: introducing ? introNames.map((n) => n.trim()).filter(Boolean) : [],
          intro_contacts: introducing ? introNames.map((n, i) => (n.trim() ? introContacts[i].trim() : null)).filter((c) => c !== null) : [],
          contact: contact.trim(),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "That didn't send. Try again.");
      setResponseId(typeof body.id === "string" ? body.id : null);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't send. Try again.");
    } finally {
      setSending(false);
    }
  }

  if (done) return <Thanks form={form} responseId={responseId} note={note} />;

  const degree = form.degree ?? 1;
  const from = form.referrer_name;

  if (step === -1) {
    return (
      <Shell note={note}>
        <p className="eyebrow">{cold ? "You don't know them. Good." : degree > 1 && from ? `${from} sent you this` : `${name} asked for your help`}</p>
        <h1 className="display mt-4 text-[44px] leading-[0.92]">
          {cold
            ? `Would you buy from ${name}?`
            : degree >= 3
              ? "Last hop. Just the offer."
              : degree === 2
                ? "Would you buy this from a stranger?"
                : `What should ${name} make first?`}
        </h1>
        <p className="mt-5 text-[16px] leading-7 text-muted">
          {cold
            ? `${qs.length} taps, about 20 seconds. Your answers move ${name}'s pick live.`
            : degree > 1
            ? `${qs.length} taps, about 30 seconds.`
            : `${qs.length} taps, about a minute.`}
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
      note={note}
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
            {q.kind !== "tie" && !(degree > 1 && step === 0) ? (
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
          {introducing && (
            <div className="mb-10">
              <Title>{degree > 1 ? "Who else is this for?" : `Who could you introduce ${name} to?`}</Title>
              <p className="mt-3 text-[15px] text-muted">
                {degree > 1
                  ? "A first name is enough. Nothing is sent to them."
                  : "First names are enough. Nothing is sent to them."}
              </p>
              <div className="mt-5 space-y-3">
                {introNames.map((n, i) => (
                  <div key={i}>
                    <input
                      value={n}
                      maxLength={LIMITS.intro_name}
                      onChange={(e) => setIntroNames((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                      placeholder={i === 0 ? "e.g. Priya" : "Another name (optional)"}
                      aria-label={`Person ${i + 1}`}
                      className="h-12 w-full border-b-[1.5px] border-line bg-transparent text-[16px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none"
                    />
                    {n.trim() && (
                      <input
                        value={introContacts[i]}
                        maxLength={LIMITS.contact}
                        onChange={(e) => setIntroContacts((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                        placeholder={`${n.trim()}'s phone or email (optional)`}
                        aria-label={`${n.trim()}'s phone or email`}
                        inputMode="email"
                        autoComplete="off"
                        className={`h-10 w-full border-b border-line bg-transparent pl-4 text-[15px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none ${badContact(introContacts[i]) ? "border-danger" : ""}`}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {degree === 1 && !cold ? (
            <>
              <Title>Last one: a line about {name}?</Title>
              <textarea
                value={vouch}
                maxLength={LIMITS.vouch}
                onChange={(e) => setVouch(e.target.value)}
                rows={3}
                placeholder={`e.g. ${name} is the most disciplined person I know.`}
                className="mt-6 w-full resize-none bg-sidebar px-4 py-3.5 text-[16px] leading-7 shadow-[inset_0_0_0_1px_var(--color-line)] outline-none placeholder:text-faint focus:shadow-frame focus-visible:outline-none"
              />
            </>
          ) : (
            <>
              <Title>Your first name</Title>
            </>
          )}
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
          <div className="mt-10">
            <p className="text-[15px] font-bold">Want to hear when it&apos;s out?</p>
            <p className="mt-1 text-[14px] text-muted">{name} will tell you on launch day.</p>
            <input
              value={contact}
              maxLength={LIMITS.contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Phone or email (optional)"
              aria-label="Your phone or email (optional)"
              inputMode="email"
              autoComplete="email"
              className={`mt-3 h-12 w-full border-b-[1.5px] border-line bg-transparent text-[16px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none ${badContact(contact) ? "border-danger" : ""}`}
            />
          </div>
          {(error || contactError) && <p className="mt-6 text-[14px] font-medium text-danger">{error ?? contactError}</p>}
          <button type="button" onClick={submit} disabled={sending || !!contactError} className="btn btn-primary mt-8 h-14 w-full text-[16px]">
            {sending ? "Sending…" : `Send to ${name}`}
          </button>
        </div>
      )}
    </Shell>
  );
}

function Thanks({ form, responseId, note }: { form: PublicForm; responseId: string | null; note?: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const degree = form.degree ?? 1;
  const name = form.creator_first_name;
  // The live crowd form ends here too: the room is watching the screen, not passing links on.
  const cold = form.demo === true && degree === 1 && !form.questions.some((q) => q.kind === "tie");
  const last = degree >= 3 || cold;

  async function spread() {
    if (!responseId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/forms/${form.id}/pass`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response_id: responseId }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Couldn't make that link.");
      setLink(`${window.location.origin}${body.share_path}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't make that link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell note={note}>
      <span className="cut-sm grid size-14 place-items-center bg-ink text-white">
        <Check className="size-6" strokeWidth={3} />
      </span>
      <h1 className="display mt-8 text-[40px] leading-[0.95]">Sent. Thank you.</h1>
      <p className="mt-4 text-[16px] leading-7 text-muted">
        {cold
          ? `Look up: the model reruns with your answer and may change ${name}'s pick.`
          : last
          ? "That's the end of the chain."
          : "Know someone this is for? Send them a shorter version."}
      </p>
      {!last && !link && (
        <button type="button" onClick={spread} disabled={busy || !responseId} className="btn btn-primary mt-8 h-14 w-full text-[16px]">
          {busy ? "Making the link…" : degree === 1 ? "Send it to someone they don't know" : "Send it one hop further"}
          <ArrowRight className="size-4" strokeWidth={2.5} />
        </button>
      )}
      {link && (
        <div className="mt-8">
          <p className="eyebrow">Their form</p>
          <p className="mt-2 text-[14px] leading-6 text-muted">
            {degree === 1
              ? "They won't be asked how they know you. They'll hear the work and the price, and say how that lands."
              : "One last round of the same offer, then the chain stops. Still not about knowing anyone."}
          </p>
          <div className="mt-3 flex items-stretch">
            <span className="flex min-w-0 flex-1 items-center bg-sidebar px-3 font-mono text-[13px] shadow-[inset_0_0_0_1px_var(--color-line)]">
              <span className="truncate">{link}</span>
            </span>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="btn btn-primary btn-sm h-10 w-[96px] [clip-path:none]"
            >
              {copied ? <Check className="size-3.5" strokeWidth={3} /> : <Copy className="size-3.5" strokeWidth={2.25} />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
      {err && <p className="mt-4 text-[14px] font-medium text-danger">{err}</p>}
    </Shell>
  );
}

function Shell({ children, top, note }: { children: ReactNode; top?: ReactNode; note?: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[520px] flex-col px-6 pt-6 pb-10">
      {note && <p className="-mx-6 -mt-6 mb-5 bg-ink px-6 py-2.5 text-center text-[13px] font-medium text-white">{note}</p>}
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
