"use client";

import { useState } from "react";
import { AlertTriangle, ChevronRight, Info } from "lucide-react";
import type { DriverStep, ModelResult, Ticket } from "@/lib/model/result";

/** Steps closer to ×1 than this count as "no effect" and are folded into one line. */
const NEUTRAL = 0.02;
/** A step this strong (or its inverse) fills half the bar track. */
const MAX_LOG = Math.log(2);

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** One plain line from the model's long reason: no citations, no parentheses, no repeated label. */
function shortReason(s: DriverStep): string {
  let text = s.reason;
  // Drop parentheticals, innermost first, so nested ones go too.
  while (/\([^()]*\)/.test(text)) text = text.replace(/\s*\([^()]*\)/g, "");
  text = text.replace(/\s+/g, " ").replace(/\s+([.,;:])/g, "$1").trim();
  const colon = text.indexOf(": ");
  if (colon > 0) {
    const head = text.slice(0, colon);
    const tail = text.slice(colon + 2);
    text = head.toLowerCase() === s.label.toLowerCase() ? tail : head;
  }
  text = text.replace(/^x\d+(\.\d+)?\s*\.?\s*/i, "");
  text = text.split(/(?<=[a-z0-9%])\.\s|;\s/i)[0].split(": ")[0];
  return cap(text.replace(/[.\s]+$/, ""));
}

const perThousand = (rate: number) => (rate * 1000).toFixed(rate * 1000 < 1 ? 2 : 1);

export function HowItGotThere({ top, result }: { top: Ticket; result: ModelResult }) {
  const { steps, base_rate, final_rate } = top.drivers;
  const moved = steps.filter((s) => Math.abs(s.value - 1) >= NEUTRAL);
  const flat = steps.filter((s) => Math.abs(s.value - 1) < NEUTRAL);
  const combined = base_rate > 0 ? final_rate / base_rate : 1;

  const assumptions = result.warnings.filter((w) => /^key assumption:/i.test(w));
  const notes = result.warnings.filter((w) => !/^key assumption:/i.test(w));

  return (
    <div className="mt-4 animate-rise space-y-6">
      {/* Start → finish */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 bg-sidebar px-5 py-4">
        <RateCell label="Typical creator" value={perThousand(base_rate)} />
        <span className="font-mono text-[13px] font-bold whitespace-nowrap">×{combined.toFixed(2)} →</span>
        <RateCell label="You, with this product" value={perThousand(final_rate)} strong />
      </div>

      {/* What moved it */}
      <div>
        <p className="eyebrow mb-2">What moved the number</p>
        <ul className="divide-y divide-line border-y border-line">
          {moved.map((s) => (
            <StepRow key={s.key} step={s} />
          ))}
        </ul>
        {flat.length > 0 && (
          <p className="mt-3 text-[12px] text-faint">
            No effect: {flat.map((s) => s.label.toLowerCase()).join(", ")}
          </p>
        )}
      </div>

      {/* Risk and assumptions */}
      {(top.key_risk || assumptions.length > 0) && (
        <div className="space-y-3">
          {top.key_risk && (
            <Callout icon={<AlertTriangle className="size-4" strokeWidth={2.5} />} title="Biggest risk" danger>
              {top.key_risk}
            </Callout>
          )}
          {assumptions.map((w, i) => (
            <Callout key={i} icon={<Info className="size-4" strokeWidth={2.5} />} title="Key assumption">
              {w.replace(/^key assumption:\s*/i, "")}
            </Callout>
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <ul className="space-y-1 text-[12px] leading-5 text-faint">
          {notes.map((w, i) => (
            <li key={i}>· {w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RateCell({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "text-right" : ""}>
      <p className="eyebrow">{label}</p>
      <p className={`mt-1 tabular-nums ${strong ? "text-[24px] font-bold" : "text-[20px] font-semibold text-muted"}`}>
        {value}
        <span className="ml-1 text-[12px] font-normal text-muted">sales / 1k views</span>
      </p>
    </div>
  );
}

function StepRow({ step }: { step: DriverStep }) {
  const [open, setOpen] = useState(false);
  const up = step.value > 1;
  const width = Math.min(Math.abs(Math.log(step.value)) / MAX_LOG, 1) * 50;

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="grid w-full grid-cols-[minmax(0,1fr)_minmax(80px,140px)_56px] items-center gap-4 py-3 text-left hover:bg-hover sm:grid-cols-[minmax(0,1fr)_180px_64px]"
      >
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-[14px] font-semibold">
            <ChevronRight
              className={`size-3.5 shrink-0 text-faint transition-transform ${open ? "rotate-90" : ""}`}
              strokeWidth={2.5}
            />
            {step.label}
          </span>
          <span className="mt-0.5 block truncate pl-[18px] text-[12px] text-muted">{shortReason(step)}</span>
        </span>

        {/* Diverging bar, centred on ×1 */}
        <span className="relative h-2.5 bg-line" aria-hidden>
          <span className="absolute inset-y-[-3px] left-1/2 w-px bg-faint" />
          <span
            className={`absolute inset-y-0 ${up ? "left-1/2 bg-ink" : "right-1/2 bg-danger"}`}
            style={{ width: `${width}%` }}
          />
        </span>

        <span className={`text-right font-mono text-[14px] font-bold tabular-nums ${up ? "" : "text-danger"}`}>
          ×{step.value.toFixed(2)}
        </span>
      </button>
      {open && <p className="animate-rise pr-4 pb-3 pl-[18px] text-[12px] leading-5 text-muted">{step.reason}</p>}
    </li>
  );
}

function Callout({
  icon,
  title,
  danger,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`flex gap-3 border-l-[3px] px-4 py-3 ${danger ? "border-danger bg-danger/5" : "border-ink bg-sidebar"}`}>
      <span className={`mt-0.5 ${danger ? "text-danger" : ""}`}>{icon}</span>
      <div>
        <p className="eyebrow">{title}</p>
        <p className="mt-1 text-[13px] leading-5">{children}</p>
      </div>
    </div>
  );
}
