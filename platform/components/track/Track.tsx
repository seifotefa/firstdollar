"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Play, Square } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { rankedTickets } from "@/lib/build/context";
import { dayDate, introStats, maybeNames, templatePlan, type IntroTarget, type LaunchPlan } from "@/lib/launch/plan";
import { LeakChain } from "@/components/launch/Leaks";
import { pct } from "@/lib/model/format";
import { buildModelInput } from "@/lib/model/input";
import type { Referral, Ticket } from "@/lib/model/result";
import type { ReferralHop } from "@/lib/ask/form";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile } from "@/lib/profile/types";
import { DEMO_SCENARIOS, scenarioDays, scenariosFrom, weekForecast, type DemoScenario } from "@/lib/track/demo";
import { applyToModel, launchTotals, plannedDms, toModel } from "@/lib/track/toModel";
import { emptyTrack, readTrack, type AfterLaunch, type TrackDay, type TrackState } from "@/lib/track/types";
import { expectedLine, type ExpectedLine } from "@/lib/track/expected";
import { useLiveRun } from "@/lib/track/useLiveRun";
import { ActualVsExpected, NextThirty, SharingChain } from "./Charts";
import { VerdictCard } from "./Verdict";

/** Step 6: what came of launch week, with the model re-run live on the real numbers. */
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

/** The ticket Track follows: the product being built, else the model's first pick. */
function useTicket(profile: ModelProfile): Ticket | undefined {
  const tickets = useMemo(() => rankedTickets(profile), [profile]);
  const productName = profile.build?.product.name ?? tickets[0]?.name;
  return tickets.find((t) => t.name === productName) ?? tickets[0];
}

function Body() {
  const { profile, patchProfile, demo: persona } = useProfile();
  const ticket = useTicket(profile);
  const plan = profile.launch ?? null;
  const track = useMemo(() => readTrack(profile.track), [profile.track]);

  // The profile the model reads, with what Track knows added. Re-run whenever it changes.
  const model = useMemo(() => {
    if (!ticket || !plan) return null;
    const base = buildModelInput(profile).profile;
    const wn = base.warm_network as { reachable_contacts?: number } | null | undefined;
    const fields = toModel({
      track,
      hops: profile.launch_referral,
      product: { name: ticket.name, price: ticket.price },
      reachable: wn?.reachable_contacts,
      plannedDms: plannedDms(plan.tasks),
    });
    return { input: applyToModel(base, fields), fields };
  }, [profile, ticket, plan, track]);
  const run = useLiveRun(model?.input ?? null);

  const [demo, setDemo] = useState(false);
  // Like /about?demo: the scripted launch week is for the pitch only.
  useEffect(() => setDemo(new URLSearchParams(window.location.search).has("demo")), []);
  // Owned here, not by DemoPlayer: the first click on a profile without a plan seeds one, which swaps
  // the empty state for the page; the week keeps playing because Body stays mounted.
  const week = useDemoWeek(profile, patchProfile);
  // Marcus (the demo persona) keeps his fixed weeks; anyone else gets weeks from the model's forecast for this product.
  const scenarios = useMemo(() => {
    if (persona || !ticket) return DEMO_SCENARIOS;
    const wn = buildModelInput(profile).profile.warm_network as { reachable_contacts?: number } | null | undefined;
    const f = weekForecast(ticket, wn?.reachable_contacts);
    return f ? scenariosFrom(f) : DEMO_SCENARIOS;
  }, [persona, ticket, profile]);

  if (!ticket || !plan || !model) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div>
          <p className="text-[24px] font-semibold tracking-[-0.03em]">Start your launch week first</p>
          <Link href="/launch" className="btn btn-primary mt-6">Go to launch week</Link>
          {demo && ticket && (
            <div className="mx-auto mt-8 max-w-[560px] text-left">
              <DemoPlayer week={week} scenarios={scenarios} ticket={ticket} profile={profile} />
            </div>
          )}
        </div>
      </div>
    );
  }

  const live = run.result?.tickets.find((t) => t.name === ticket.name) ?? ticket;
  const verdict = (run.result?.after_launch as AfterLaunch | null | undefined) ?? null;
  const line = expectedLine(live, verdict, track.days);
  const referral = (run.result?.referral as Referral | null | undefined) ?? null;
  const setPlan = (next: LaunchPlan) => patchProfile({ launch: next });

  return (
    <div className="mx-auto w-full max-w-[860px] px-6 pt-12 pb-24">
      <p className="eyebrow">Tracking</p>
      <h1 className="display mt-3 text-[40px] leading-[0.95] sm:text-[52px]">{profile.build?.cover.title || plan.product}</h1>
      {demo && <DemoPlayer week={week} scenarios={scenarios} ticket={live} profile={profile} />}
      <VerdictCard verdict={verdict} hasNumbers={launchTotals(track).days > 0} run={run} />
      <Results
        plan={plan}
        track={track}
        hops={profile.launch_referral ?? null}
        suggested={suggestedHops(profile, plan)}
        notes={model.fields.notes}
        setTrack={(next) => patchProfile({ track: next })}
        setHops={(rows) => patchProfile({ launch_referral: rows })}
      />
      <ActualVsExpected ticket={live} line={line} actual={track.days.map((d) => d.sales)} />
      {verdict && <NextThirty verdict={verdict} />}
      {referral && <SharingChain referral={referral} product={ticket.name} />}
      <LeakChain plan={plan} maybes={maybeNames(profile)} />
      <Intros plan={plan} setPlan={setPlan} />
      <Progress plan={plan} ticket={live} line={line} />
    </div>
  );
}

type DemoWeek = {
  state: { id: DemoScenario["id"]; day: number } | null;
  playing: boolean;
  play: (s: DemoScenario, ticket: Ticket) => void;
  stop: () => void;
};

/**
 * Demo mode: a scripted launch week, one day every 1.5 s, so the verdict
 * moves live. Seeds the launch plan first if there is none (the plan "Start
 * from the checklist" makes); fills the hop table on the last day.
 */
function useDemoWeek(profile: ModelProfile, patchProfile: (p: Partial<ModelProfile>) => void): DemoWeek {
  const latest = useRef(profile);
  latest.current = profile;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [state, setState] = useState<DemoWeek["state"]>(null);
  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  const halt = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  const play = (s: DemoScenario, ticket: Ticket) => {
    halt();
    const p = latest.current;
    // As LaunchWeek's "Start from the checklist".
    const launch = p.launch ?? templatePlan(p, { name: p.build?.cover.title || ticket.name, price: p.build?.product.price ?? ticket.price ?? null });
    patchProfile({ launch, track: emptyTrack(), launch_referral: null });
    const full = scenarioDays(s, ticket.launch.expected_sales);
    let day = 0;
    setState({ id: s.id, day: 0 });
    timer.current = setInterval(() => {
      day += 1;
      const now = latest.current;
      const days: TrackDay[] = full.map((d, i) => (i < day ? d : { views: null, sales: null }));
      patchProfile({
        track: { ...readTrack(now.track), days },
        launch: now.launch ? { ...now.launch, tasks: now.launch.tasks.map((t) => (t.day <= day ? { ...t, done: true } : t)) } : now.launch,
        ...(day >= 7 ? { launch_referral: s.hops } : {}),
      });
      setState({ id: s.id, day });
      if (day >= 7) halt();
    }, 1500);
  };
  const stop = () => {
    halt();
    setState(null);
  };
  return { state, playing: state != null && state.day < 7, play, stop };
}

/** The demo's buttons. The numbers are made up, whoever's profile is loaded; a fictional persona says so. */
function DemoPlayer({ week, scenarios, ticket, profile }: { week: DemoWeek; scenarios: DemoScenario[]; ticket: Ticket; profile: ModelProfile }) {
  const { state, playing, play, stop } = week;
  const name = profile.creator?.name;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 bg-sidebar px-4 py-3 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <span className="eyebrow mr-1 text-[10px]">
        Demo numbers{name ? ` · ${name}` : ""}
        {profile.fictional ? " (fictional)" : ""}
      </span>
      {scenarios.map((s) => (
        <button key={s.id} type="button" onClick={() => play(s, ticket)} disabled={playing} className="btn btn-secondary btn-sm">
          <Play className="size-3.5" /> Play launch week: {s.label.toLowerCase()}
        </button>
      ))}
      {playing && (
        <button type="button" onClick={stop} className="btn btn-secondary btn-sm">
          <Square className="size-3.5" /> Stop
        </button>
      )}
      {state && (
        <span className="ml-auto font-mono text-[11px] text-muted">
          {scenarios.find((s) => s.id === state.id)?.label}: {state.day ? `day ${state.day} of 7` : "starting"}
        </span>
      )}
    </div>
  );
}

/** Launch week at a glance: tasks done, the model's expected sales (see expectedLine), and its chance of a first sale. */
function Progress({ plan, ticket, line }: { plan: LaunchPlan; ticket: Ticket; line: ExpectedLine }) {
  const done = plan.tasks.filter((t) => t.done).length;
  const total = plan.tasks.length;
  const days = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const tasks = plan.tasks.filter((t) => t.day === d);
    return { day: d, done: tasks.filter((t) => t.done).length, total: tasks.length };
  });

  return (
    <div className="mt-10 grid gap-6 border-y border-line py-6 sm:grid-cols-3">
      <Stat label="Launch tasks done" value={`${done}/${total}`} />
      <Stat label={`Launch week sales, ${line.kind}`} value={`~${line.total.toFixed(1)}`} />
      <Stat label="Chance of a first sale in 30 days" value={pct(ticket.p_at_least_one_sale)} />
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

const HOP_KEYS = ["sent", "opened", "bought", "reshared"] as const;
type HopKey = (typeof HOP_KEYS)[number];
const HOP_LABELS: Record<HopKey, string> = { sent: "Sent", opened: "Opened", bought: "Bought", reshared: "Passed on" };
const HOP_NAMES = ["You → your people", "Their people", "One more hop"];
type HopText = Record<HopKey, string>;
const asText = (n: number | undefined) => (n ? String(n) : "");

/** Seif's suggested hop numbers from what the platform already knows: shown as hints until the creator types. */
function suggestedHops(profile: ModelProfile, plan: LaunchPlan): HopText[] {
  const wn = buildModelInput(profile).profile.warm_network as { referral?: { opted_in_contacts?: number } | null } | undefined;
  const stats = introStats(plan);
  return [
    { sent: asText(wn?.referral?.opted_in_contacts), opened: "", bought: "", reshared: asText(stats.asked) },
    { sent: asText(stats.introduced), opened: asText(stats.introduced), bought: asText(stats.bought), reshared: "" },
    { sent: "", opened: "", bought: "", reshared: "" },
  ];
}

const toNumber = (raw: string): number | null => {
  const digits = raw.replace(/[^\d]/g, "");
  return digits === "" ? null : Number(digits);
};

/** The real numbers: daily views and sales, and Seif's hop table. Every change re-runs the model. */
function Results({
  plan,
  track,
  hops,
  suggested,
  notes,
  setTrack,
  setHops,
}: {
  plan: LaunchPlan;
  track: TrackState;
  hops: ReferralHop[] | null;
  suggested: HopText[];
  notes: string[];
  setTrack: (t: TrackState) => void;
  setHops: (rows: ReferralHop[] | null) => void;
}) {
  const { completeStep, completed } = useProfile();
  const totals = launchTotals(track);
  const rows: ReferralHop[] = [0, 1, 2].map((i) => hops?.[i] ?? { hop: i + 1, sent: 0, opened: 0, bought: 0, reshared: 0 });
  const setDay = (i: number, key: keyof TrackDay, raw: string) =>
    setTrack({ ...track, days: track.days.map((d, j) => (j === i ? { ...d, [key]: toNumber(raw) } : d)) });
  const setHop = (i: number, key: HopKey, raw: string) => {
    const next = rows.map((h, j) => (j === i ? { ...h, hop: j + 1, [key]: toNumber(raw) ?? 0 } : { ...h, hop: j + 1 }));
    setHops(next.some((h) => h.sent || h.opened || h.bought || h.reshared) ? next : null);
  };
  const cell =
    "h-10 w-full min-w-0 border-b border-white/30 bg-transparent text-center font-mono text-[15px] tabular-nums outline-none placeholder:text-white/25 focus:border-white";

  return (
    <div className="mt-10 cut bg-ink px-5 pt-6 pb-7 text-white sm:px-8">
      <p className="eyebrow text-white/50">After launch week</p>
      <h2 className="display mt-3 text-[30px] leading-none sm:text-[36px]">How did it go?</h2>
      <p className="mt-3 max-w-[560px] text-[14px] leading-6 text-white/70">Your numbers replace the model&apos;s guesses. The verdict above updates as you type.</p>

      <p className="eyebrow mt-7 text-white/50">Each day: views of your launch posts, and every sale</p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse">
          <thead>
            <tr>
              <th className="w-[72px]" />
              {track.days.map((_, i) => (
                <th key={i} className="eyebrow px-1 pb-1 text-center text-[10px] font-normal text-white/50">
                  Day {i + 1}
                  {dayDate(plan.start, i + 1) && <span className="block normal-case tracking-normal text-white/35">{dayDate(plan.start, i + 1)}</span>}
                </th>
              ))}
              <th className="eyebrow px-1 pb-1 text-right text-[10px] font-normal text-white/50">Total</th>
            </tr>
          </thead>
          <tbody>
            {(["views", "sales"] as const).map((key) => (
              <tr key={key}>
                <th scope="row" className="eyebrow pr-2 text-left text-[10px] font-normal text-white/50">{key === "views" ? "Views" : "Sales"}</th>
                {track.days.map((d, i) => (
                  <td key={i} className="px-1">
                    <input aria-label={`Day ${i + 1} ${key}`} value={d[key] ?? ""} onChange={(e) => setDay(i, key, e.target.value)} inputMode="numeric" placeholder="·" className={cell} />
                  </td>
                ))}
                <td className="px-1 text-right font-mono text-[15px] font-bold tabular-nums">{(key === "views" ? totals.views : totals.sales).toLocaleString("en")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-8">
        <p className="eyebrow text-white/50">Through your people, hop by hop</p>
        <p className="mt-2 max-w-[560px] text-[13px] leading-5 text-white/60">Hop 1: people you messaged. Hop 2: who they sent it to.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left">
            <thead>
              <tr>
                <th className="eyebrow pb-1 text-[10px] font-medium text-white/50">Hop</th>
                {HOP_KEYS.map((k) => (
                  <th key={k} className="eyebrow pb-1 text-[10px] font-medium text-white/50">{HOP_LABELS[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((h, i) => (
                <tr key={i}>
                  <td className="py-1 pr-3 text-[13px] whitespace-nowrap text-white/80">{HOP_NAMES[i]}</td>
                  {HOP_KEYS.map((k) => (
                    <td key={k} className="py-1 pr-3">
                      <input
                        value={asText(h[k])}
                        onChange={(e) => setHop(i, k, e.target.value)}
                        inputMode="numeric"
                        placeholder={suggested[i]?.[k] || "0"}
                        aria-label={`${HOP_NAMES[i]}: ${HOP_LABELS[k]}`}
                        className="h-9 w-full border-b border-white/30 bg-transparent font-mono text-[16px] outline-none placeholder:text-white/30 focus:border-white"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {notes.length > 0 && (
        <ul className="mt-4 space-y-1 text-[13px] leading-5 text-[#ff8a9b]">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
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
