"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, Loader2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { rankedTickets } from "@/lib/build/context";
import { firstSaleChance, introStats, maybeNames, type IntroTarget, type LaunchPlan } from "@/lib/launch/plan";
import { LeakChain } from "@/components/launch/Leaks";
import { pct } from "@/lib/model/format";
import { buildModelInput } from "@/lib/model/input";
import type { Ticket } from "@/lib/model/result";
import { useProfile } from "@/lib/profile/store";

/** Step 6: what came of launch week, and the real numbers back into the model. */
export function Track() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Track it" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <StepGate step="track">
          <Body />
        </StepGate>
      </div>
    </div>
  );
}

function Body() {
  const { profile, patchProfile } = useProfile();
  const tickets = useMemo(() => rankedTickets(profile), [profile]);
  const productName = profile.build?.product.name ?? tickets[0]?.name;
  const ticket: Ticket | undefined = tickets.find((t) => t.name === productName) ?? tickets[0];
  const plan = profile.launch ?? null;

  if (!ticket || !plan) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div>
          <p className="text-[24px] font-semibold tracking-[-0.03em]">Start your launch week first</p>
          <Link href="/launch" className="btn btn-primary mt-6">Go to launch week</Link>
        </div>
      </div>
    );
  }

  const setPlan = (next: LaunchPlan) => patchProfile({ launch: next });

  return (
    <div className="mx-auto w-full max-w-[860px] px-6 pt-12 pb-24">
      <p className="eyebrow">Tracking</p>
      <h1 className="display mt-3 text-[40px] leading-[0.95] sm:text-[52px]">{profile.build?.cover.title || plan.product}</h1>
      <LeakChain plan={plan} maybes={maybeNames(profile)} />
      <p className="mt-3 text-[13px] leading-5 text-muted">Mark what actually happened below. The leak above follows those ticks.</p>
      <Intros plan={plan} setPlan={setPlan} />
      <Progress plan={plan} ticket={ticket} />
      <Results ticket={ticket} />
    </div>
  );
}

/** Launch week at a glance: tasks done, and where the model expected sales to be by now. */
function Progress({ plan, ticket }: { plan: LaunchPlan; ticket: Ticket }) {
  const done = plan.tasks.filter((t) => t.done).length;
  const total = plan.tasks.length;
  const chance = firstSaleChance(ticket.launch.expected_sales);
  const week = ticket.launch.expected_sales.reduce((a, b) => a + b, 0);
  const days = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const tasks = plan.tasks.filter((t) => t.day === d);
    return { day: d, done: tasks.filter((t) => t.done).length, total: tasks.length };
  });

  return (
    <div className="mt-10 grid gap-6 border-y border-line py-6 sm:grid-cols-3">
      <Stat label="Launch tasks done" value={`${done}/${total}`} />
      <Stat label="Sales the model expected" value={`~${week.toFixed(1)}`} />
      <Stat label="Chance of a first sale by day 7" value={pct(chance[chance.length - 1] ?? 0)} />
      <div className="grid grid-cols-7 gap-1.5 sm:col-span-3">
        {days.map((d) => (
          <div key={d.day}>
            <div className="h-1.5 bg-line">
              <div className="h-full bg-ink" style={{ width: d.total ? `${(d.done / d.total) * 100}%` : "0%" }} />
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-muted">
              Day {d.day} · {d.done}/{d.total}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-1 font-mono text-[28px] font-bold tabular-nums">{value}</p>
    </div>
  );
}

/** The friends asked to introduce the creator, and who each one reached. */
function Intros({ plan, setPlan }: { plan: LaunchPlan; setPlan: (p: LaunchPlan) => void }) {
  const stats = introStats(plan);
  const intros = plan.tasks.filter((t) => t.kind === "intro");
  if (!intros.length) return null;

  const toggle = (taskId: string, name: string, key: "introduced" | "bought") =>
    setPlan({
      ...plan,
      tasks: plan.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              intros: t.intros?.map((x): IntroTarget => {
                if (x.name !== name) return x;
                const next = { ...x, [key]: !x[key] };
                // A purchase implies the intro happened; undoing an intro undoes the purchase.
                if (key === "bought" && next.bought) next.introduced = true;
                if (key === "introduced" && !next.introduced) next.bought = false;
                return next;
              }),
            }
          : t,
      ),
    });

  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="display text-[28px] leading-none">Your intros</h2>
        <p className="font-mono text-[12px] text-muted">
          {stats.asked}/{stats.rows.length} friends asked · {stats.introduced}/{stats.named} introduced · {stats.bought} bought
        </p>
      </div>
      <p className="mt-2 text-[14px] text-muted">Friends of friends: the people you want to reach, through someone they trust.</p>
      <ul className="mt-4 space-y-3">
        {intros.map((t) => (
          <li key={t.id} className="shadow-[inset_0_0_0_1px_var(--color-line)]">
            <div className="flex items-baseline justify-between gap-3 px-4 py-3">
              <p className="text-[15px] font-bold">{t.connector ?? "Someone"}</p>
              <span className={`eyebrow text-[10px] ${t.done ? "text-ink" : ""}`}>{t.done ? "Asked" : `Ask on day ${t.day}`}</span>
            </div>
            {t.intros?.length ? (
              <ul className="border-t border-line">
                {t.intros.map((x) => (
                  <li key={x.name} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                    <span className="min-w-0 flex-1 truncate text-[14px]">{x.name}</span>
                    <Toggle on={x.introduced} label="Introduced" onClick={() => toggle(t.id, x.name, "introduced")} />
                    <Toggle on={x.bought} label="Bought" onClick={() => toggle(t.id, x.name, "bought")} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-line px-4 py-2.5 text-[13px] text-muted">Passing it around, no names given.</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onClick}
      className={`eyebrow inline-flex h-7 items-center gap-1 px-2 text-[10px] shadow-[inset_0_0_0_1px_var(--color-ink)] ${on ? "bg-ink text-white" : "hover:bg-hover"}`}
    >
      {on && <Check className="size-3" strokeWidth={3} />} {label}
    </button>
  );
}

/** Real numbers back into the model: it blends them with its prior (worth 5 sales). */
function Results({ ticket }: { ticket: Ticket }) {
  const { profile, patchProfile, completeStep, completed } = useProfile();
  const [sales, setSales] = useState(String(profile.past_sales?.count ?? ""));
  const [viewers, setViewers] = useState(String(profile.past_sales?.viewers || ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [after, setAfter] = useState<{ name: string; p: number; before: number; same: boolean } | null>(null);

  async function update() {
    const count = Math.max(0, Math.round(Number(sales) || 0));
    const seen = Math.max(count, Math.round(Number(viewers) || 0));
    const past_sales = { count, viewers: seen, avg_price: ticket.price ?? null };
    setBusy(true);
    setError(null);
    try {
      const input = buildModelInput({ ...profile, past_sales }).profile;
      const res = await fetch("/api/model/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The model didn't run.");
      const top = [...body.result.tickets].sort((a: Ticket, b: Ticket) => a.rank - b.rank)[0] as Ticket;
      patchProfile({ past_sales, model_run: { result: body.result, engine_ms: body.engine_ms, ran_at: new Date().toISOString() } });
      setAfter({ name: top.name, p: top.p_at_least_one_sale, before: ticket.p_at_least_one_sale, same: top.name === ticket.name });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-16 cut bg-ink px-6 pt-6 pb-7 text-white sm:px-8">
      <p className="eyebrow text-white/50">After launch week</p>
      <h2 className="display mt-3 text-[30px] leading-none sm:text-[36px]">How did it go?</h2>
      <p className="mt-3 max-w-[520px] text-[14px] leading-6 text-white/70">
        Your real numbers go back into the model. It trusts them as much as five sales&apos; worth of its own estimate, so your next pick is based on you.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="block">
          <span className="eyebrow text-white/50">Sales</span>
          <input value={sales} onChange={(e) => setSales(e.target.value)} inputMode="numeric" placeholder="0" className="mt-1 h-11 w-full border-b border-white/30 bg-transparent font-mono text-[20px] outline-none placeholder:text-white/30 focus:border-white" />
        </label>
        <label className="block">
          <span className="eyebrow text-white/50">People who saw it (if you know)</span>
          <input value={viewers} onChange={(e) => setViewers(e.target.value)} inputMode="numeric" placeholder="e.g. 120" className="mt-1 h-11 w-full border-b border-white/30 bg-transparent font-mono text-[20px] outline-none placeholder:text-white/30 focus:border-white" />
        </label>
        <button type="button" disabled={busy || sales === ""} onClick={update} className="btn h-11 bg-white px-5 text-ink hover:bg-white/90">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" strokeWidth={2.25} />} Update the model
        </button>
      </div>
      {after && (
        <p className="mt-6 animate-rise text-[15px] leading-6">
          {after.same ? (
            <>
              With your numbers: <strong>{pct(after.p)}</strong> chance of a sale in the next 30 days for {after.name} (it was {pct(after.before)}). The model now counts your own sales, not just its estimate.
            </>
          ) : (
            <>
              With your numbers, the model now ranks <strong>{after.name}</strong> first ({pct(after.p)}). See it on Your first product.
            </>
          )}
        </p>
      )}
      {error && <p className="mt-4 text-[14px] text-[#ff8a9b]">{error}</p>}
      <button
        type="button"
        onClick={() => completeStep("track")}
        disabled={completed.includes("track")}
        className="btn mt-6 h-11 px-5 text-white shadow-[inset_0_0_0_1.5px_white] hover:bg-white hover:text-ink disabled:opacity-60"
      >
        <Check className="size-4" strokeWidth={2.5} /> {completed.includes("track") ? "Path complete" : "Finish your path"}
      </button>
    </div>
  );
}
