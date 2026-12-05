"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { hours, money, pct } from "@/lib/model/format";
import type { ModelResult, Referral, Ticket } from "@/lib/model/result";
import { PRODUCT_TYPES } from "@/lib/model/input";
import { HowItGotThere } from "./HowItGotThere";

const typeLabel = (t: string) => PRODUCT_TYPES.find((p) => p.value === t)?.label ?? t;

/** Launch day by which the expected sales add up to a ~50% chance of the first one (1 - e^-0.69). */
function firstSaleDay(t: Ticket): number | null {
  let cum = 0;
  for (let i = 0; i < t.launch.expected_sales.length; i++) {
    cum += t.launch.expected_sales[i];
    if (cum >= 0.69) return t.launch.days[i] ?? i + 1;
  }
  return null;
}

/** The model's pick: what it is, how likely, and the few things that decided it. */
export function Answer({
  result,
  vouches,
  pick,
}: {
  result: ModelResult;
  vouches: { text: string; first_name: string }[];
  /** Which ticket to explain (top-3 #1). Defaults to the model's rank 1. */
  pick?: string;
}) {
  const [details, setDetails] = useState(false);
  const top = (pick && result.tickets.find((t) => t.name === pick)) || [...result.tickets].sort((a, b) => a.rank - b.rank)[0];
  if (!top) return null;

  const steps = top.drivers.steps.filter((s) => Math.abs(s.value - 1) > 0.04);
  const ups = [...steps].filter((s) => s.value > 1).sort((a, b) => b.value - a.value).slice(0, 2);
  const down = [...steps].filter((s) => s.value < 1).sort((a, b) => a.value - b.value)[0];
  const warmShare = top.channels?.warm_share ?? 0;
  const day = firstSaleDay(top);
  const vouch = vouches[0];

  return (
    <div className="animate-rise">
      <div className="cut bg-ink px-6 pt-6 pb-7 text-white sm:px-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="eyebrow text-white/50">Sell this first</p>
            <h2 className="display mt-3 text-[36px] leading-[0.95] sm:text-[48px]">{top.name}</h2>
            <p className="mt-3 font-mono text-[13px] text-white/60">
              {typeLabel(top.type)} · {money(top.price)}
            </p>
          </div>
          <div className="text-right">
            <p className="display text-[64px] leading-none tabular-nums sm:text-[80px]">{pct(top.p_at_least_one_sale)}</p>
            <p className="eyebrow mt-2 text-white/50">chance of a first sale</p>
          </div>
        </div>
        <dl className="mt-8 grid grid-cols-3 border-t border-white/15 pt-5">
          <Fact label="Time to make" value={hours(top.creator_hours)} />
          <Fact label="First sale" value={day ? `Launch day ${day}` : "After week 1"} />
          <Fact label="Typical month" value={money(top.revenue.median)} />
        </dl>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {ups.map((s) => (
          <Reason key={s.key} up title={s.reason}>
            {s.label}
          </Reason>
        ))}
        {warmShare > 0.1 && <Reason up>{pct(warmShare)} of sales from your people</Reason>}
        {down && <Reason title={down.reason}>{down.label}</Reason>}
      </div>

      {result.referral && <Chain referral={result.referral} name={top.name} />}

      {vouch && (
        <p className="mt-5 border-l-[3px] border-ink pl-3 text-[15px] leading-6 italic">
          &ldquo;{vouch.text}&rdquo;
          {vouch.first_name && <span className="not-italic text-muted"> {vouch.first_name}</span>}
        </p>
      )}

      <button
        type="button"
        onClick={() => setDetails((d) => !d)}
        className="eyebrow mt-6 inline-flex items-center gap-1.5 hover:text-ink"
      >
        <ChevronDown className={`size-3.5 transition-transform ${details ? "rotate-180" : ""}`} strokeWidth={2.5} />
        How the model got there
      </button>
      {details && <HowItGotThere top={top} result={result} />}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="eyebrow text-white/50">{label}</dt>
      <dd className="mt-1 text-[18px] font-bold tabular-nums sm:text-[22px]">{value}</dd>
    </div>
  );
}

function Reason({ up, title, children }: { up?: boolean; title?: string; children: React.ReactNode }) {
  return (
    <span
      title={title}
      className={`inline-flex h-8 items-center gap-1.5 px-3 text-[13px] font-semibold ${
        up ? "bg-hover text-ink" : "text-muted shadow-[inset_0_0_0_1px_var(--color-line)]"
      }`}
    >
      {up ? <ArrowUp className="size-3.5" strokeWidth={2.5} /> : <ArrowDown className="size-3.5" strokeWidth={2.5} />}
      {children}
    </span>
  );
}

/** The referral chain: the people who opted in pass it on, and what that adds. Never changes the pick. */
function Chain({ referral, name }: { referral: Referral; name: string }) {
  const t = referral.per_ticket.find((x) => x.name === name);
  const opted = Math.round(referral.by_hop[0]?.recipients ?? 0);
  const reached = referral.by_hop.slice(1).reduce((s, h) => s + h.recipients, 0);
  const lift = t ? t.p_first_sale_with - t.p_first_sale_without : 0;
  return (
    <div className="mt-5 px-5 py-4 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <p className="eyebrow">Passed on by your people</p>
      <p className="mt-2 text-[15px] leading-6">
        {opted} {opted === 1 ? "person" : "people"} opted in to hear at launch. If they pass it on, the model expects it to reach about{" "}
        <strong>{Math.round(reached)}</strong> more people and bring <strong>{referral.extra_buyers.toFixed(1)}</strong> more buyers
        {t && lift >= 0.005 ? (
          <>
            , taking the chance of a first sale from {pct(t.p_first_sale_without)} to <strong>{pct(t.p_first_sale_with)}</strong>
          </>
        ) : null}
        .
      </p>
      <p className="mt-1.5 text-[13px] leading-5 text-muted">
        Each person who opens it brings {referral.r.toFixed(2)} more on average
        {referral.observed ? ", learned from your launch" : ""}.{" "}
        {referral.r < 1 ? `Below 1, so chains fade${referral.drops_off_at_hop ? ` by hop ${referral.drops_off_at_hop}` : ""}: ask people by name to pass it on.` : "Above 1: it can spread on its own."}{" "}
        The chain doesn&apos;t change which product is picked.
      </p>
    </div>
  );
}
