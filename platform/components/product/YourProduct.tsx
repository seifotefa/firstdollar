"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Pencil, Play, Plus, RotateCcw, Trash2, Users, X } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { summarise, type FormResponse, type NetworkNode } from "@/lib/ask/form";
import { money, num, pct } from "@/lib/model/format";
import { buildModelInput, PRODUCT_TYPES, type ProductIdea } from "@/lib/model/input";
import type { ModelResult } from "@/lib/model/result";
import { nextStep } from "@/lib/pathway";
import { keepChoice } from "@/lib/build/context";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile, TopPick } from "@/lib/profile/types";
import { Answer } from "./Answer";
import { PickChoice } from "./PickChoice";
import { TopThree } from "./TopThree";
import { RunView, STAGES } from "./RunView";

type Phase =
  | { kind: "setup" }
  | { kind: "running"; since: number }
  | { kind: "replay"; stage: number }
  | { kind: "answer" }
  | { kind: "error"; message: string; problems?: string[] };

export function YourProduct() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Your first product" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <StepGate step="product">
          <Engine />
        </StepGate>
      </div>
    </div>
  );
}

function Engine() {
  const router = useRouter();
  const { profile, patchProfile, completeStep } = useProfile();
  const input = useMemo(() => buildModelInput(profile), [profile]);
  const run = profile.model_run ?? null;
  const [phase, setPhase] = useState<Phase>(() => (run ? { kind: "answer" } : { kind: "setup" }));
  const [result, setResult] = useState<ModelResult | null>(run?.result ?? null);
  const [engineMs, setEngineMs] = useState<number | null>(run?.engine_ms ?? null);
  const results = useRef<HTMLDivElement>(null);

  const top3 = run?.top3 ?? [];
  // Runs saved before best/fastest existed (or by the voice path) only have top3, already in model order.
  const best = run?.best ?? top3.find((p) => !p.note) ?? top3[0] ?? null;
  const fastest = useMemo(() => {
    if (run?.fastest !== undefined) return run.fastest;
    const f = top3.filter((p) => !p.note).reduce<TopPick | null>((a, p) => (!a || p.time_to_first_dollar_days < a.time_to_first_dollar_days ? p : a), null);
    return f && f.name !== best?.name ? f : null;
  }, [run?.fastest, top3, best?.name]);
  const chosenName = run?.chosen?.name ?? best?.name;

  function choose(pick: TopPick) {
    if (!run) return;
    const draft = profile.build;
    const switching = draft && draft.product.name !== pick.name;
    if (switching && !window.confirm(`You've started writing ${draft.product.name}. Switch to ${pick.name}? Its draft and launch plan will be cleared.`)) return;
    patchProfile({
      model_run: { ...run, chosen: { rank: pick.rank, name: pick.name } },
      ...(switching ? { build: null, launch: null } : {}),
    });
    completeStep("product");
    router.push(nextStep("product")!.href);
  }
  // Generated ideas exist only in the result: fall back to its ticket order.
  const inputOrder = useMemo(() => {
    const own = ((input.profile.candidate_products as { name: string }[]) ?? []).map((c) => c.name);
    return own.length ? own : (result?.tickets ?? []).map((t) => t.name);
  }, [input.profile, result]);
  const vouches = summarise(profile.ask?.responses ?? []).vouches.filter((v) => v.public);
  const calls = Boolean(profile.constraints?.calls);

  // ---- the room's answers: polled while this step is open, used only when the presenter reruns ----
  const ask = profile.ask ?? null;
  const [roomCount, setRoomCount] = useState<number | null>(null);
  const [compare, setCompare] = useState<{ before: TopPick | null; answers: number } | null>(null);
  async function fetchRoom() {
    if (!ask?.form_id) return null;
    const res = await fetch(`/api/forms/${ask.form_id}/responses`, { headers: { "x-form-secret": ask.secret }, cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { opens: number; responses: FormResponse[] };
    const net = await fetch(`/api/forms/${ask.form_id}/network`, { headers: { "x-form-secret": ask.secret }, cache: "no-store" });
    const network = net.ok ? ((await net.json()) as { nodes: NetworkNode[] }).nodes : (ask.network ?? []);
    return { ...ask, responses: body.responses, opens: body.opens, network };
  }
  useEffect(() => {
    if (!ask?.form_id) return;
    let stopped = false;
    const poll = async () => {
      const next = await fetchRoom().catch(() => null);
      if (!stopped && next) setRoomCount(next.responses.length);
    };
    void poll();
    const t = setInterval(poll, 5000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.form_id, ask?.secret]);
  const ranWith = run?.answers ?? ask?.responses?.length ?? 0;
  const fresh = roomCount != null ? Math.max(0, roomCount - ranWith) : 0;

  /** Pulls the latest answers from the server, then reruns the model on them, keeping the old pick to compare. */
  async function rerunWithRoom() {
    const next = await fetchRoom().catch(() => null);
    if (!next) return start();
    setCompare({ before: best, answers: ranWith });
    const p = { ...profile, ask: next };
    patchProfile({ ask: next });
    return start(p);
  }

  async function start(p: ModelProfile = profile) {
    setPhase({ kind: "running", since: performance.now() });
    try {
      // One run: ai's recommendTop3 (POST /api/recommend) returns the 3 picks and the model output.
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      const body = await res.json();
      if (!res.ok) {
        setPhase({ kind: "error", message: body.error ?? "The model didn't run.", problems: body.problems });
        return;
      }
      setResult(body.result);
      setEngineMs(body.engine_ms);
      patchProfile({
        ...(body.candidates?.length ? { candidate_products: body.candidates } : {}),
        ...(body.ai_extract ? { ai_extract: body.ai_extract } : {}),
        model_run: {
          result: body.result,
          engine_ms: body.engine_ms,
          ran_at: new Date().toISOString(),
          answers: p.ask?.responses?.length ?? 0,
          top3: body.top3,
          note: body.note,
          best: body.best ?? null,
          fastest: body.fastest ?? null,
          chosen: keepChoice(p.model_run?.chosen, body.top3 ?? []),
        },
      });
      setPhase({ kind: "replay", stage: 0 });
    } catch {
      setPhase({ kind: "error", message: "Couldn't reach the app server." });
    }
  }

  // A newer run landed from elsewhere (the live /crowd page in another tab): show it.
  useEffect(() => {
    if (!run || phase.kind !== "answer") return;
    setResult(run.result);
    setEngineMs(run.engine_ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.ran_at]);

  // Inputs changed after a run: the old answer no longer applies.
  useEffect(() => {
    if (!run && phase.kind === "answer") setPhase({ kind: "setup" });
  }, [run, phase.kind]);

  useEffect(() => {
    if (phase.kind !== "replay") return;
    const t = setTimeout(
      () => setPhase(phase.stage + 1 < STAGES.length ? { kind: "replay", stage: phase.stage + 1 } : { kind: "answer" }),
      STAGES[phase.stage].ms,
    );
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase.kind === "replay" && phase.stage === 0) results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (phase.kind === "answer") results.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [phase]);

  const a = input.profile.audience as { followers?: number } | undefined;
  const wn = input.profile.warm_network as { reachable_contacts?: number } | undefined;
  const hpw = profile.constraints?.hours_per_week;
  const hasResult = result && (phase.kind === "replay" || phase.kind === "answer");

  return (
    <div className="mx-auto w-full max-w-[820px] px-6 pt-12 pb-24">
      <h1 className="display text-[44px] leading-[0.95] sm:text-[56px]">What should you sell first?</h1>
      <p className="mt-4 text-[15px] text-muted">Every idea, simulated 10,000 times. The model's best picks, and how soon each gets you a first sale.</p>

      <dl className="mt-10 grid grid-cols-2 border-y border-line sm:grid-cols-4">
        <Tile label="Followers" value={a?.followers ? num(a.followers) : "None yet"} />
        <Tile label="People to message" value={wn?.reachable_contacts ? String(wn.reachable_contacts) : "—"} />
        <Tile label="Hours a month" value={hpw != null ? String(hpw * 4) : "—"} />
        <Tile label="Ideas" value={String(inputOrder.length)} />
      </dl>

      {!profile.candidate_products?.length && <Ideas />}

      {input.missing.length > 0 && (
        <p className="mt-6 text-[14px] text-muted">
          <span className="font-bold text-ink">Still needed:</span> {input.missing.join(" · ")}
        </p>
      )}

      <div ref={results} className="scroll-mt-6 pt-10">
        {phase.kind === "setup" && (
          <button type="button" onClick={() => void start()} disabled={input.missing.length > 0} className="btn btn-primary h-14 px-7 text-[16px]">
            <Play className="size-4" strokeWidth={2.5} fill="currentColor" />
            Run the model
          </button>
        )}

        {phase.kind === "running" && <Running since={phase.since} />}

        {phase.kind === "error" && (
          <div className="shadow-frame px-5 py-4">
            <p className="text-[15px] font-bold">{phase.message}</p>
            {phase.problems?.length ? <p className="mt-1 font-mono text-[12px] text-muted">{phase.problems.join(" · ")}</p> : null}
            <button type="button" onClick={() => void start()} className="btn btn-secondary btn-sm mt-4">
              <RotateCcw className="size-3.5" strokeWidth={2.25} /> Try again
            </button>
          </div>
        )}

        {hasResult && phase.kind === "answer" && (
          <>
            {ask && (
              <RoomBlock
                compare={compare}
                best={best}
                ranWith={ranWith}
                fresh={fresh}
                onRerun={() => void rerunWithRoom()}
              />
            )}
            {best && fastest && (
              <div className="mb-14">
                <PickChoice best={best} fastest={fastest} selected={chosenName ?? best.name} onChoose={choose} />
              </div>
            )}
            {top3.length > 0 && <TopThree picks={top3} note={run?.note ?? null} />}
            <p className="eyebrow mt-14 mb-5">{chosenName && chosenName !== best?.name ? "Why this pick" : "Why #1"}</p>
            <Answer result={result} vouches={vouches} pick={chosenName} />
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const pick = top3.find((p) => p.name === chosenName) ?? best;
                  if (pick) choose(pick);
                  else {
                    completeStep("product");
                    router.push(nextStep("product")!.href);
                  }
                }}
                className="btn btn-primary h-12 px-6 text-[15px]"
              >
                Build it
                <ArrowRight className="size-4" strokeWidth={2.5} />
              </button>
              <button type="button" onClick={() => setPhase({ kind: "replay", stage: 0 })} className="btn btn-secondary btn-sm h-12 px-4">
                <Play className="size-3.5" strokeWidth={2.25} /> Watch again
              </button>
              <button type="button" onClick={() => void start()} className="btn btn-secondary btn-sm h-12 px-4">
                <RotateCcw className="size-3.5" strokeWidth={2.25} /> Run again
              </button>
            </div>
            <p className="eyebrow mt-14 mb-5">All ideas compared</p>
          </>
        )}

        {hasResult && (
          <>
            <RunView
              key={phase.kind === "replay" ? `run-${run?.ran_at}` : "done"}
              result={result}
              inputOrder={inputOrder}
              calls={calls}
              stage={phase.kind === "replay" ? phase.stage : STAGES.length}
            />
            <div className="mt-4 flex items-center justify-between gap-4">
              <p className="font-mono text-[11px] text-faint">
                {result.n_draws.toLocaleString()} runs per idea · seed 42 · {engineMs != null ? `${(engineMs / 1000).toFixed(2)} s` : ""}
              </p>
              {phase.kind === "replay" && (
                <button type="button" onClick={() => setPhase({ kind: "answer" })} className="eyebrow hover:text-ink">
                  Skip
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Rerun with the room's answers: how many answers the shown run used, how many new ones
 * are waiting on the server, and after a rerun, the pick before the room next to the pick now.
 */
function RoomBlock({
  compare,
  best,
  ranWith,
  fresh,
  onRerun,
}: {
  compare: { before: TopPick | null; answers: number } | null;
  best: TopPick | null;
  ranWith: number;
  fresh: number;
  onRerun: () => void;
}) {
  const before = compare?.before ?? null;
  const changed = Boolean(before && best && before.name !== best.name);
  return (
    <div className="mb-14 shadow-frame px-5 py-5">
      {compare && before && best ? (
        <>
          <p className="eyebrow">{changed ? "The room changed the pick" : "The room agreed"}</p>
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-[13px] text-muted">Before the room · {compare.answers} answers</p>
              <p className="mt-1 text-[17px] font-bold leading-snug">{before.name}</p>
              <p className="mt-1 font-mono text-[13px] text-muted tabular-nums">
                {pct(before.p_first_sale)} chance · {money(before.expected_revenue_30d)} first month
              </p>
            </div>
            <div>
              <p className="text-[13px] text-muted">With the room · {ranWith} answers</p>
              <p className="mt-1 text-[17px] font-bold leading-snug">{best.name}</p>
              <p className="mt-1 font-mono text-[13px] tabular-nums">
                {pct(best.p_first_sale)} chance · {money(best.expected_revenue_30d)} first month
              </p>
            </div>
          </div>
        </>
      ) : (
        <p className="text-[15px]">
          This pick used <span className="font-bold">{ranWith} answers</span>.{" "}
          {fresh > 0 ? `${fresh} new from the room.` : "No new answers yet."}
        </p>
      )}
      <button type="button" onClick={onRerun} disabled={fresh === 0} className="btn btn-primary mt-5 h-12 px-6 text-[15px] disabled:opacity-50">
        <Users className="size-4" strokeWidth={2.5} />
        {fresh > 0 ? `Rerun with the room's answers (${fresh} new)` : "Rerun with the room's answers"}
      </button>
    </div>
  );
}

function Running({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(performance.now());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div>
      <div className="relative h-1 overflow-hidden bg-line">
        <div className="absolute inset-y-0 w-2/5 animate-scan bg-ink" />
      </div>
      <p className="mt-4 flex justify-between text-[15px] font-medium">
        Running the model
        <span className="font-mono text-muted tabular-nums">{((now - since) / 1000).toFixed(2)} s</span>
      </p>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-line py-4 pr-4 even:border-l even:pl-4 sm:border-l sm:pl-4 sm:first:border-l-0 sm:first:pl-0">
      <dt className="eyebrow">{label}</dt>
      <dd className="display mt-1 text-[26px] leading-8 tabular-nums">{value}</dd>
    </div>
  );
}

/** The creator's own ideas, when none were generated. One line until edited. */
function Ideas() {
  const { profile, patchProfile } = useProfile();
  const saved = profile.product_ideas ?? [];
  const [editing, setEditing] = useState(saved.length === 0);
  const ideas: ProductIdea[] = saved.length ? saved : [{ name: "", type: "download", price: null }];
  const save = (next: ProductIdea[]) => patchProfile({ product_ideas: next, model_run: null });
  const update = (i: number, patch: Partial<ProductIdea>) => save(ideas.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const named = saved.filter((i) => i.name.trim());

  if (!editing) {
    return (
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {named.map((i) => (
          <span key={i.name} className="inline-flex h-8 items-center bg-hover px-3 text-[13px] font-semibold">
            {i.name}
          </span>
        ))}
        <button type="button" onClick={() => setEditing(true)} className="eyebrow ml-1 inline-flex h-8 items-center gap-1.5 hover:text-ink">
          <Pencil className="size-3" strokeWidth={2.5} /> Edit
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6 shadow-[inset_0_0_0_1px_var(--color-line)] px-5 pt-3 pb-4">
      <ol>
        {ideas.map((idea, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto] items-center gap-x-3 sm:grid-cols-[1fr_140px_80px_auto]">
            <input
              value={idea.name}
              onChange={(e) => update(i, { name: e.target.value })}
              placeholder="A product idea"
              aria-label={`Idea ${i + 1}`}
              className="h-11 min-w-0 border-b border-line bg-transparent text-[14px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none"
            />
            <select
              value={idea.type}
              onChange={(e) => update(i, { type: e.target.value })}
              aria-label={`Idea ${i + 1} format`}
              className="order-last h-11 border-b border-line bg-transparent text-[14px] outline-none focus:border-ink sm:order-none"
            >
              {PRODUCT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <input
              value={idea.price ?? ""}
              onChange={(e) => update(i, { price: e.target.value ? Math.max(1, Number(e.target.value)) : null })}
              type="number"
              inputMode="decimal"
              placeholder="$"
              aria-label={`Idea ${i + 1} price`}
              className="order-last h-11 min-w-0 border-b border-line bg-transparent font-mono text-[14px] outline-none placeholder:text-faint focus:border-ink sm:order-none"
            />
            <button
              type="button"
              aria-label={`Remove idea ${i + 1}`}
              onClick={() => save(ideas.filter((_, j) => j !== i))}
              className="row-start-1 grid size-8 place-items-center text-faint hover:text-ink sm:row-auto"
            >
              <Trash2 className="size-3.5" strokeWidth={2} />
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center justify-between">
        {ideas.length < 5 ? (
          <button
            type="button"
            onClick={() => save([...ideas, { name: "", type: "download", price: null }])}
            className="eyebrow inline-flex items-center gap-1.5 hover:text-ink"
          >
            <Plus className="size-3.5" strokeWidth={2.5} /> Add idea
          </button>
        ) : (
          <span />
        )}
        {named.length > 0 && (
          <button type="button" onClick={() => setEditing(false)} className="eyebrow inline-flex items-center gap-1.5 hover:text-ink">
            <X className="size-3.5" strokeWidth={2.5} /> Done
          </button>
        )}
      </div>
    </div>
  );
}
