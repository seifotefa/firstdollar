"use client";

import { money, pct } from "@/lib/model/format";
import { PRODUCT_TYPES } from "@/lib/model/input";
import type { TopPick } from "@/lib/profile/types";

const typeLabel = (t: string) => PRODUCT_TYPES.find((p) => p.value === t)?.label ?? t;
const days = (d: number) => (d < 1 ? "under a day" : `about ${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"}`);

/** The three quickest paths to a first dollar (ai's recommendTop3), fastest first. */
export function TopThree({ picks, note }: { picks: TopPick[]; note: string | null }) {
  return (
    <div className="animate-rise">
      <p className="eyebrow mb-5">Your three quickest first products</p>
      <ol className="grid gap-4">
        {picks.map((p) => (
          <li key={p.name} className="shadow-frame px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
              <h3 className="display text-[24px] leading-tight sm:text-[28px]">
                <span className="text-faint">{p.rank}.</span> {p.name}
              </h3>
              <p className="font-mono text-[13px] text-muted">
                {typeLabel(p.type)} · {money(p.price)}
              </p>
            </div>
            <p className="mt-2 text-[15px] font-semibold">
              First dollar in {days(p.time_to_first_dollar_days)}
              {p.slow ? " (slow start)" : ""} · {pct(p.p_first_sale)} chance of a sale in 30 days
            </p>
            {p.note && <p className="mt-1 text-[14px] text-muted">Note: {p.note}</p>}
            <ul className="mt-3 grid gap-1.5 text-[14px] text-muted">
              {p.why.map((w) => (
                <li key={w}>· {w}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {note && <p className="mt-4 text-[14px] text-muted">{note}</p>}
    </div>
  );
}
