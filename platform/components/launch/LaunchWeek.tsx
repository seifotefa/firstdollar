"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, Check, Copy, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { buildText, creatorContext, rankedTickets } from "@/lib/build/context";
import { formatById } from "@/lib/build/formats";
import { DAY_THEMES, PUSH_DAYS, dayDate, firstSaleChance, maybeNames, templatePlan, withLink, type IntroTarget, type LaunchPlan, type LaunchTask } from "@/lib/launch/plan";
import { AudienceBrief } from "@/components/launch/AudienceBrief";
import { LeakChain } from "@/components/launch/Leaks";
import type { LaunchWriteRequest, LaunchWriteResponse } from "@/lib/launch/write.server";
import { money, pct } from "@/lib/model/format";
import { nextStep } from "@/lib/pathway";
import type { Ticket } from "@/lib/model/result";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile } from "@/lib/profile/types";

export function LaunchWeek() {
  const { profile } = useProfile();
  const done = profile.launch?.tasks.filter((t) => t.done).length ?? 0;
  const total = profile.launch?.tasks.length ?? 0;
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Launch week" actions={total ? <span className="eyebrow">{done}/{total} done</span> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <StepGate step="launch">
          <Body />
        </StepGate>
      </div>
    </div>
  );
}

function useWriteRequest() {
  const { profile } = useProfile();
  return (plan: LaunchPlan, extra: Partial<LaunchWriteRequest>): LaunchWriteRequest => ({
    mode: "all",
    product: { name: plan.product, price: plan.price, format: profile.build ? formatById(profile.build.format).deliverable : undefined },
    creator: creatorContext(profile),
    product_summary: buildText(profile.build?.doc) || undefined,
    tasks: plan.tasks.map(({ id, day, kind, title, who, copy }) => ({ id, day, kind, title, who, copy })),
    audience: audienceFor(profile.audience_brief, plan.product),
    ...extra,
  });
}

/** The confirmed brief for this product, in the shape the writer reads. */
function audienceFor(b: ModelProfile["audience_brief"], product: string): LaunchWriteRequest["audience"] {
  if (!b?.confirmed || b.product !== product) return undefined;
  return { who: b.who, where: b.where, pains: b.pains, words: b.words, objections: b.objections };
}

async function postWrite(req: LaunchWriteRequest): Promise<LaunchWriteResponse> {
  const res = await fetch("/api/launch/write", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
  const body = (await res.json()) as LaunchWriteResponse | { error: string };
  if (!res.ok || !("kind" in body)) throw new Error("error" in body ? body.error : "The assistant didn't answer.");
  return body;
}

function Body() {
  const { profile, patchProfile } = useProfile();
  const tickets = useMemo(() => rankedTickets(profile), [profile]);
  const productName = profile.build?.product.name ?? tickets[0]?.name;
  const ticket: Ticket | undefined = tickets.find((t) => t.name === productName) ?? tickets[0];
  const plan = profile.launch ?? null;
  const makeReq = useWriteRequest();
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [day, setDay] = useState(0);

  if (!ticket || !productName) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div>
          <p className="text-[24px] font-semibold tracking-[-0.03em]">Run the model first</p>
          <Link href="/product" className="btn btn-primary mt-6">Go to your first product</Link>
        </div>
      </div>
    );
  }

  const title = profile.build?.cover.title || productName;
  const price = profile.build?.product.price ?? ticket.price ?? null;
  const setPlan = (next: LaunchPlan) => patchProfile({ launch: next });
  const briefReady = Boolean(profile.audience_brief?.confirmed && profile.audience_brief.product === title);

  async function create(withAi: boolean) {
    const base = templatePlan(profile, { name: title, price });
    setPlan(base);
    if (withAi) await writeAll(base);
  }

  async function writeAll(base: LaunchPlan) {
    setWriting(true);
    setError(null);
    try {
      const out = await postWrite(makeReq(base, { mode: "all" }));
      if (out.kind === "all") {
        const byId = new Map(out.copies.map((c) => [c.id, c.copy]));
        patchProfile({ launch: { ...base, written_by: "ai", tasks: base.tasks.map((t) => (byId.has(t.id) ? { ...t, copy: byId.get(t.id)! } : t)) } });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-[860px] px-6 pt-12 pb-24">
      <p className="eyebrow">Launching</p>
      <h1 className="display mt-3 text-[40px] leading-[0.95] sm:text-[52px]">{title}</h1>
      <p className="mt-3 font-mono text-[13px] text-muted">
        {money(price)} · seven days, timed to when the model expects sales
      </p>

      <Forecast ticket={ticket} start={plan?.start ?? null} selected={plan ? day : null} onSelect={setDay} />

      <AudienceBrief product={title} ticket={ticket} />

      {!plan ? (
        <div className="mt-12 grid gap-3 sm:grid-cols-2">
          <button type="button" disabled={writing || !briefReady} onClick={() => create(true)} className="cut bg-ink p-5 text-left text-white hover:opacity-90 disabled:opacity-40">
            {writing ? <Loader2 className="size-5 animate-spin" /> : <Sparkles className="size-5" strokeWidth={2} />}
            <p className="mt-4 text-[16px] font-bold">{writing ? "Writing your week…" : "Write my launch week"}</p>
            <p className="mt-1 text-[13px] leading-5 text-white/60">
              {briefReady
                ? "Every message, plus each post as an Instagram caption, a reel or TikTok script and an X post, written for who this is for. About 30 seconds."
                : "Confirm who this is for first, so the posts speak to them."}
            </p>
          </button>
          <button type="button" disabled={writing} onClick={() => create(false)} className="group shadow-frame p-5 text-left hover:bg-ink hover:text-white disabled:opacity-40">
            <Check className="size-5" strokeWidth={2} />
            <p className="mt-4 text-[16px] font-bold">Start from the checklist</p>
            <p className="mt-1 text-[13px] leading-5 text-muted group-hover:text-white/70">The same week with fill-in-the-blank messages. Instant.</p>
          </button>
        </div>
      ) : (
        <>
          <Settings plan={plan} setPlan={setPlan} />
          <LeakChain plan={plan} maybes={maybeNames(profile)} />
          {writing && (
            <div className="mt-6 flex items-center gap-2 bg-hover px-4 py-3 text-[14px] font-semibold">
              <Loader2 className="size-4 animate-spin" /> Writing every message and post…
            </div>
          )}
          <DayTabs plan={plan} day={shownDay(plan, day)} onSelect={setDay} />
          <Day day={shownDay(plan, day)} plan={plan} ticket={ticket} setPlan={setPlan} />
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button type="button" disabled={writing} onClick={() => writeAll(plan)} className="eyebrow inline-flex items-center gap-1.5 hover:text-ink disabled:opacity-40">
              <Sparkles className="size-3" strokeWidth={2.5} /> Rewrite every message with AI
            </button>
            <button
              type="button"
              onClick={() => confirm("Start the plan again? Your edits and ticks are cleared.") && patchProfile({ launch: null })}
              className="eyebrow hover:text-danger"
            >
              Start the plan again
            </button>
          </div>
          <Finish />
        </>
      )}
      {error && <p className="mt-4 text-[14px] text-danger">{error}</p>}
    </div>
  );
}

/** The model's launch curve: expected sales per day and the running chance of a first sale. */
function Forecast({
  ticket,
  start,
  selected,
  onSelect,
}: {
  ticket: Ticket;
  start: string | null;
  selected: number | null;
  onSelect: (day: number) => void;
}) {
  const es = ticket.launch.expected_sales;
  const chance = firstSaleChance(es);
  const max = Math.max(...es, 0.01);
  const firstDay = chance.findIndex((c) => c >= 0.5);
  const week = es.reduce((a, b) => a + b, 0);
  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[18px] font-bold">
          {firstDay >= 0 ? (
            <>
              Your first sale most likely comes by <span className="underline decoration-2 underline-offset-4">day {ticket.launch.days[firstDay]}</span>
            </>
          ) : (
            "The first sale is likely after launch week"
          )}
        </p>
        <p className="font-mono text-[12px] text-muted">about {week.toFixed(1)} sales expected this week</p>
      </div>
      <div className="mt-5 grid grid-cols-7 gap-1.5">
        {es.map((e, i) => {
          const day = ticket.launch.days[i] ?? i + 1;
          const push = PUSH_DAYS.includes(day);
          const on = selected === day;
          return (
            <button key={day} type="button" onClick={() => onSelect(day)} className="flex flex-col text-left" aria-pressed={on}>
              <div className={`flex h-28 items-end ${on ? "bg-hover" : "bg-sidebar"}`}>
                <div className={`w-full ${push ? "bg-ink" : "bg-faint"}`} style={{ height: `${Math.max(4, (e / max) * 100)}%` }} title={`${e.toFixed(2)} expected sales`} />
              </div>
              <p className={`mt-2 font-mono text-[11px] ${on || push ? "font-bold text-ink" : "text-muted"}`}>Day {day}</p>
              <p className="font-mono text-[10px] text-faint">{dayDate(start, day) ?? `${pct(chance[i])}`}</p>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] leading-5 text-faint">
        Black bars are push days, when the model expects the most sales. Tap a day to open it. Under each day: about the chance of at least one sale by then.
      </p>
    </div>
  );
}

function Settings({ plan, setPlan }: { plan: LaunchPlan; setPlan: (p: LaunchPlan) => void }) {
  return (
    <div className="mt-10 grid gap-4 border-y border-line py-5 sm:grid-cols-[1fr_200px]">
      <p className="self-center text-[13px] leading-5 text-muted">
        No store link needed: people get it by replying to your message, or by DMing you the keyword in each post.
      </p>
      <label className="block">
        <span className="eyebrow">Day 1 is</span>
        <input
          type="date"
          value={plan.start ?? ""}
          onChange={(e) => setPlan({ ...plan, start: e.target.value || null })}
          className="mt-1 h-10 w-full border-b border-line bg-transparent font-mono text-[14px] outline-none focus:border-ink focus-visible:outline-none"
        />
      </label>
    </div>
  );
}

function shownDay(plan: LaunchPlan, day: number) {
  if (plan.tasks.some((t) => t.day === day)) return day;
  return plan.tasks.find((t) => !t.done)?.day ?? plan.tasks[0]?.day ?? 0;
}

function DayTabs({ plan, day, onSelect }: { plan: LaunchPlan; day: number; onSelect: (day: number) => void }) {
  const days = [0, 1, 2, 3, 4, 5, 6, 7].filter((d) => plan.tasks.some((t) => t.day === d));
  return (
    <div className="mt-8 -mx-6 overflow-x-auto px-6" role="tablist" aria-label="Launch days">
      <div className="flex min-w-max gap-1 border-b border-line">
        {days.map((d) => {
          const tasks = plan.tasks.filter((t) => t.day === d);
          const done = tasks.filter((t) => t.done).length;
          const allDone = done === tasks.length;
          const active = d === day;
          const push = PUSH_DAYS.includes(d);
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(d)}
              className={`shrink-0 px-3 pt-2.5 pb-3 text-left ${active ? "shadow-[inset_0_-2px_0_var(--color-ink)]" : "hover:bg-hover"}`}
            >
              <span className="flex items-center gap-1.5">
                <span className={`eyebrow text-[10px] ${active ? "text-ink" : ""}`}>{d === 0 ? "Before" : `Day ${d}`}</span>
                {push && <span className="eyebrow text-[10px] text-ink">Push</span>}
                {allDone && <Check className="size-3 text-ink" strokeWidth={3} />}
              </span>
              <span className={`mt-1 block text-[13px] font-bold whitespace-nowrap ${allDone && !active ? "text-muted" : ""}`}>{DAY_THEMES[d].title}</span>
              <span className="mt-0.5 block font-mono text-[10px] text-faint tabular-nums">
                {done}/{tasks.length}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Day({ day, plan, ticket, setPlan }: { day: number; plan: LaunchPlan; ticket: Ticket; setPlan: (p: LaunchPlan) => void }) {
  const tasks = plan.tasks.filter((t) => t.day === day);
  if (!tasks.length) return null;
  const theme = DAY_THEMES[day];
  const push = PUSH_DAYS.includes(day);
  const i = ticket.launch.days.indexOf(day);
  const expected = i >= 0 ? ticket.launch.expected_sales[i] : null;
  const date = dayDate(plan.start, day);
  const allDone = tasks.every((t) => t.done);
  const update = (id: string, patch: Partial<LaunchTask>) => setPlan({ ...plan, tasks: plan.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

  return (
    <section className="mt-6" role="tabpanel">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className={`font-mono text-[12px] ${allDone ? "text-faint line-through" : "text-muted"}`}>{day === 0 ? "Before" : `Day ${day}`}</span>
        <h2 className={`display text-[28px] leading-none ${allDone ? "text-faint" : ""}`}>{theme.title}</h2>
        {push && <span className="eyebrow bg-ink px-1.5 py-0.5 text-[10px] text-white">Push day</span>}
        {date && <span className="font-mono text-[12px] text-muted">{date}</span>}
        {expected != null && <span className="ml-auto font-mono text-[12px] text-muted">~{expected.toFixed(1)} sales expected</span>}
      </div>
      <p className="mt-2 text-[14px] text-muted">{theme.why}</p>
      <ul className="mt-4 space-y-3">
        {tasks.map((t) => (
          <TaskCard key={t.id} task={t} plan={plan} onChange={(patch) => update(t.id, patch)} />
        ))}
      </ul>
    </section>
  );
}

function TaskCard({ task, plan, onChange }: { task: LaunchTask; plan: LaunchPlan; onChange: (patch: Partial<LaunchTask>) => void }) {
  const makeReq = useWriteRequest();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [versions, setVersions] = useState<string[] | null>(null);
  const [picked, setPicked] = useState(0);
  const kind = { prep: "To do", dm: "Direct message", intro: "Intro request", post: "Post", story: "Story", followup: "Follow-up" }[task.kind];

  async function suggest() {
    setBusy(true);
    setError(null);
    try {
      const out = await postWrite(makeReq(plan, { mode: "one", task_id: task.id }));
      if (out.kind === "one") {
        setVersions(out.versions);
        setPicked(0);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`shadow-[inset_0_0_0_1px_var(--color-line)] ${task.done ? "bg-sidebar" : "bg-white"}`}>
      <div className="flex items-start gap-3 px-4 py-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={task.done}
          aria-label={task.done ? "Mark not done" : "Mark done"}
          onClick={() => onChange({ done: !task.done })}
          className={`mt-0.5 grid size-5 shrink-0 place-items-center shadow-[inset_0_0_0_1.5px_var(--color-ink)] ${task.done ? "bg-ink text-white" : "hover:bg-hover"}`}
        >
          {task.done && <Check className="size-3.5" strokeWidth={3} />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={`text-[15px] font-bold ${task.done ? "text-muted line-through" : ""}`}>{task.title}</p>
          <p className="eyebrow mt-0.5 text-[10px]">
            {kind}
            {task.who && ` · ${task.who}`}
          </p>
        </div>
      </div>

      {task.kind === "intro" && task.intros && task.intros.length > 0 && (
        <IntroTracker intros={task.intros} onChange={(intros) => onChange({ intros })} />
      )}

      {task.kind !== "prep" && !task.done && (
        <div className="border-t border-line">
          {versions ? (
            <div className="animate-rise">
              <div className="flex border-b border-line" role="tablist">
                {versions.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="tab"
                    aria-selected={picked === i}
                    onClick={() => setPicked(i)}
                    className={`eyebrow h-9 flex-1 text-[10px] whitespace-nowrap ${picked === i ? "text-ink shadow-[inset_0_-2px_0_var(--color-ink)]" : "hover:text-ink"}`}
                  >
                    AI suggestion {i + 1}
                  </button>
                ))}
                <button type="button" role="tab" aria-selected={false} onClick={() => setVersions(null)} className="eyebrow h-9 flex-1 text-[10px] whitespace-nowrap hover:text-ink">
                  Write your own
                </button>
              </div>
              <p className="px-4 py-3 text-[14px] leading-6 whitespace-pre-wrap">
                <Gaps text={withLink(versions[picked], plan.link)} />
              </p>
              <div className="flex gap-2 px-4 pb-3">
                <button
                  type="button"
                  onClick={() => {
                    onChange({ copy: versions[picked] });
                    setVersions(null);
                  }}
                  className="btn btn-primary btn-sm"
                >
                  <Check className="size-3.5" strokeWidth={2.5} /> Use this
                </button>
                <button type="button" disabled={busy} onClick={suggest} className="btn btn-secondary btn-sm">
                  <RefreshCw className="size-3.5" strokeWidth={2.25} /> More
                </button>
                <button type="button" onClick={() => setVersions(null)} className="btn btn-secondary btn-sm" aria-label="Close suggestions">
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <>
              <textarea
                value={task.copy}
                onChange={(e) => onChange({ copy: e.target.value })}
                aria-label={`${task.title}: text`}
                className="field-sizing-content block min-h-[84px] w-full resize-none bg-transparent px-4 py-3 text-[14px] leading-6 outline-none focus:bg-sidebar focus-visible:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(withLink(task.copy, plan.link));
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="btn btn-secondary btn-sm"
                >
                  {copied ? <Check className="size-3.5" strokeWidth={2.5} /> : <Copy className="size-3.5" strokeWidth={2.25} />}
                  {copied ? "Copied" : "Copy"}
                </button>
                <button type="button" disabled={busy} onClick={suggest} className="btn btn-secondary btn-sm">
                  {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" strokeWidth={2.25} />} Suggestions
                </button>
                {/\[ADD:/.test(task.copy) && <span className="text-[12px] text-danger">Fill in the red parts before sending</span>}
              </div>
            </>
          )}
          {error && <p className="px-4 pb-3 text-[13px] text-danger">{error}</p>}
        </div>
      )}
    </li>
  );
}

/** Each person a friend named: did the intro happen, did they buy. */
function IntroTracker({ intros, onChange }: { intros: IntroTarget[]; onChange: (intros: IntroTarget[]) => void }) {
  const set = (i: number, patch: Partial<IntroTarget>) => onChange(intros.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <ul className="border-t border-line px-4 py-2">
      {intros.map((x, i) => (
        <li key={x.name} className="flex flex-wrap items-center gap-2 py-1.5">
          <span className="min-w-[90px] text-[14px] font-bold">{x.name}</span>
          <Toggle on={x.introduced} onClick={() => set(i, { introduced: !x.introduced, bought: x.introduced ? false : x.bought })}>
            Introduced
          </Toggle>
          <Toggle on={x.bought} disabled={!x.introduced} onClick={() => set(i, { bought: !x.bought })}>
            Bought
          </Toggle>
        </li>
      ))}
    </ul>
  );
}

function Toggle({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-7 items-center gap-1 px-2.5 text-[12px] font-semibold disabled:opacity-30 ${on ? "bg-ink text-white" : "shadow-[inset_0_0_0_1px_var(--color-line)] hover:shadow-[inset_0_0_0_1px_var(--color-ink)]"}`}
    >
      {on && <Check className="size-3" strokeWidth={3} />} {children}
    </button>
  );
}

function Gaps({ text }: { text: string }) {
  const parts = text.split(/(\[ADD:[^\]]*\])/g);
  return <>{parts.map((p, i) => (p.startsWith("[ADD:") ? <span key={i} className="gap">{p}</span> : p))}</>;
}

/** Closes step 5 and moves on to tracking. */
function Finish() {
  const { completeStep, completed } = useProfile();
  const router = useRouter();
  return (
    <div className="mt-16 cut bg-ink px-6 pt-6 pb-7 text-white sm:px-8">
      <p className="eyebrow text-white/50">End of launch week</p>
      <h2 className="display mt-3 text-[30px] leading-none sm:text-[36px]">Done the week?</h2>
      <p className="mt-3 max-w-[520px] text-[14px] leading-6 text-white/70">
        Next, track what came of it: your sales, the intros your friends made, and what the model picks next.
      </p>
      <button
        type="button"
        onClick={() => {
          completeStep("launch");
          router.push(nextStep("launch")!.href);
        }}
        className="btn mt-6 h-11 bg-white px-5 text-ink hover:bg-white/90"
      >
        {completed.includes("launch") ? "Go to tracking" : "Finish launch week"} <ArrowRight className="size-4" strokeWidth={2.5} />
      </button>
    </div>
  );
}
