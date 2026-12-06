"use client";

import { ArrowRight } from "lucide-react";
import { money, pct } from "@/lib/model/format";
import type { TopPick } from "@/lib/profile/types";

const days = (d: number) => (d < 1 ? "Under 1" : String(Math.round(d)));

function ratioWords(r: number): string {
  const half = Math.round(r * 2) / 2;
  if (half === 2) return "about twice as much";
  if (half >= 2.5) return `about ${half} times as much`;
  return `about ${Math.round((r - 1) * 100)}% more`;
}

/** One line on the trade-off between the best pick and the fastest first dollar, from the numbers. */
export function tradeOff(best: TopPick, fastest: TopPick): string {
  const parts: string[] = [];
  const pb = Math.round(best.p_first_sale * 100);
  const pf = Math.round(fastest.p_first_sale * 100);
  parts.push(Math.abs(pb - pf) <= 2 ? `Both about ${Math.round((pb + pf) / 2)}%.` : `${best.name} ${pb}%, ${fastest.name} ${pf}%.`);
  const rb = best.expected_revenue_30d;
  const rf = fastest.expected_revenue_30d;
  const earns =
    rb > rf * 1.1 ? `${best.name} earns ${ratioWords(rb / rf)}` : rf > rb * 1.1 ? `${fastest.name} earns ${ratioWords(rf / rb)}` : "They earn about the same";
  const sooner = Math.round(best.time_to_first_dollar_days - fastest.time_to_first_dollar_days);
  const speed = sooner >= 1 ? `${fastest.name} gets you to a first sale about ${sooner} day${sooner === 1 ? "" : "s"} sooner` : `${fastest.name} gets you to a first sale a little sooner`;
  parts.push(`${earns}; ${speed}.`);
  return parts.join(" ");
}

/** Best pick against fastest first dollar, side by side; the creator chooses which one to build. */
export function PickChoice({
  best,
  fastest,
  selected,
  onChoose,
}: {
  best: TopPick;
  fastest: TopPick;
  selected: string;
  onChoose: (pick: TopPick) => void;
}) {
  return (
    <div className="animate-rise">
      <p className="eyebrow mb-5">Choose what to build</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card label="Best pick" pick={best} selected={selected === best.name} onChoose={onChoose} />
        <Card label="Fastest first dollar" pick={fastest} selected={selected === fastest.name} onChoose={onChoose} />
      </div>
      <p className="mt-4 text-[15px]">{tradeOff(best, fastest)}</p>
    </div>
  );
}

function Card({ label, pick, selected, onChoose }: { label: string; pick: TopPick; selected: boolean; onChoose: (pick: TopPick) => void }) {
  return (
    <div className={`shadow-frame flex flex-col px-5 py-5 ${selected ? "ring-2 ring-ink" : ""}`}>
      <p className="eyebrow">{label}{selected ? " · selected" : ""}</p>
      <h3 className="display mt-2 text-[22px] leading-tight">{pick.name}</h3>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Chance of a first sale" value={pct(pick.p_first_sale)} />
        <Stat label="Expected first month" value={money(pick.expected_revenue_30d)} />
        <Stat label="Days to first dollar" value={days(pick.time_to_first_dollar_days)} />
      </dl>
      <button type="button" onClick={() => onChoose(pick)} className={`btn mt-5 h-11 px-5 text-[15px] ${selected ? "btn-primary" : "btn-secondary"}`}>
        Build this
        <ArrowRight className="size-4" strokeWidth={2.5} />
      </button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] leading-4 text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-[18px] font-semibold">{value}</dd>
    </div>
  );
}
