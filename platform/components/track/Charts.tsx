"use client";

import { money, pct } from "@/lib/model/format";
import type { Referral, Ticket } from "@/lib/model/result";
import type { ExpectedLine } from "@/lib/track/expected";
import type { AfterLaunch, AfterLaunchOption } from "@/lib/track/types";

const W = 640;
const INK = "var(--color-ink)";
const LINE = "var(--color-line)";
const MUTED = "var(--color-muted)";

const cumulative = (xs: number[]) => {
  let c = 0;
  return xs.map((x) => (c += x));
};

const niceMax = (v: number) => {
  if (v <= 5) return 5;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / (step / 2)) * (step / 2);
};

/**
 * Cumulative sales by day: the model's expectation (given the views once there are numbers,
 * else a typical launch; see expectedLine) and its range, the real line on top.
 */
export function ActualVsExpected({ ticket, line, actual }: { ticket: Ticket; line: ExpectedLine; actual: (number | null)[] }) {
  const kind = line.kind;
  const expected = [0, ...cumulative(line.daily)];
  const days = expected.map((_, i) => i);
  // fan_chart is cumulative revenue by day over the 30 days; its spread in sales gives the range.
  const fan = ticket.fan_chart;
  const price = ticket.price > 0 ? ticket.price : null;
  const band =
    fan && price
      ? days.map((d) => {
          const i = fan.day.indexOf(d);
          return i < 0 ? null : { lo: fan.p10[i] / price, hi: fan.p90[i] / price };
        })
      : null;
  const lastDay = actual.reduce<number>((last, v, i) => (v != null ? i + 1 : last), 0);
  const actualCum = [0, ...cumulative(actual.slice(0, lastDay).map((v) => v ?? 0))];

  const H = 230;
  const pad = { l: 36, r: 16, t: 14, b: 28 };
  const top = niceMax(Math.max(...expected, ...actualCum, ...(band ?? []).map((b) => b?.hi ?? 0)) * 1.05);
  const x = (d: number) => pad.l + (d / 7) * (W - pad.l - pad.r);
  const y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const path = (vs: number[]) => vs.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const bandPts = band?.every(Boolean)
    ? [...band.map((b, i) => `${x(i).toFixed(1)},${y(b!.hi).toFixed(1)}`), ...[...band].reverse().map((b, i) => `${x(band.length - 1 - i).toFixed(1)},${y(b!.lo).toFixed(1)}`)].join(" ")
    : null;
  const ticks = [0, top / 2, top];
  const total = actualCum[actualCum.length - 1];

  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="display text-[28px] leading-none">Actual vs expected</h2>
        <p className="font-mono text-[12px] text-muted">
          {lastDay
            ? `${total} sold by day ${lastDay} · ${kind} ~${expected[lastDay].toFixed(1)}`
            : `${kind}: ~${(expected[7] ?? expected[expected.length - 1]).toFixed(1)} by day 7`}
        </p>
      </div>
      <p className="mt-2 text-[14px] text-muted">
        Cumulative sales through launch week. The line is yours; the dashed line is what the model expected{" "}
        {line.givenViews ? "from the views you entered and the contacts you messaged" : line.kind === "typical launch" ? "in a typical launch" : "on average"}.
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label="Cumulative sales by launch day, actual against the model's expectation">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={LINE} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={MUTED} className="font-mono">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {days.slice(1).map((d) => (
          <text key={d} x={x(d)} y={H - 8} textAnchor="middle" fontSize="11" fill={MUTED} className="font-mono">
            Day {d}
          </text>
        ))}
        {bandPts && <polygon points={bandPts} fill="var(--color-hover)" />}
        <path d={path(expected)} fill="none" stroke={INK} strokeWidth="1.5" strokeDasharray="5 4" />
        {lastDay > 0 && <path d={path(actualCum)} fill="none" stroke={INK} strokeWidth="3" strokeLinejoin="round" />}
        {actualCum.slice(1).map((v, i) => (
          <rect key={i} x={x(i + 1) - 3.5} y={y(v) - 3.5} width="7" height="7" fill={INK} />
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-[3px] w-5 bg-ink" /> Your sales</span>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block w-5 border-t-[1.5px] border-dashed border-ink" /> {line.label}</span>
        {bandPts && <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 bg-hover" /> Model 80% range</span>}
      </div>
    </section>
  );
}

function OptionRow({ o, tag, strong }: { o: AfterLaunchOption; tag: string | null; strong: boolean }) {
  const over = !o.fits_remaining_hours;
  return (
    <li className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 border-t border-line py-3 ${over ? "opacity-55" : ""}`}>
      <div className="min-w-0">
        <p className={`truncate text-[14px] ${strong ? "font-bold" : ""}`}>{o.product}</p>
        {tag && <p className={`eyebrow mt-0.5 text-[10px] ${over ? "text-danger" : "text-ink"}`}>{tag}</p>}
      </div>
      <p className="text-right font-mono text-[12px] tabular-nums">
        <span className="text-[15px] font-bold">{pct(o.p_first_sale_next_30)}</span>
        <span className="ml-3 text-muted">EV {money(o.ev)}</span>
      </p>
      <div className="col-span-2 h-1.5 bg-line">
        <div className={`h-full ${strong ? "bg-ink" : "bg-ink-soft"}`} style={{ width: `${Math.max(0, Math.min(1, o.p_first_sale_next_30)) * 100}%` }} />
      </div>
    </li>
  );
}

/** Next 30 days: keep promoting what launched, or launch something else. */
export function NextThirty({ verdict }: { verdict: AfterLaunch }) {
  const shown = verdict.alternatives.filter((o) => o.feasible).slice(0, 5);
  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="display text-[28px] leading-none">Next 30 days</h2>
        <p className="font-mono text-[12px] text-muted">{Math.round(verdict.remaining_hours * 10) / 10} build hours left this month</p>
      </div>
      <p className="mt-2 text-[14px] text-muted">Chance of a first sale and expected revenue for each way to spend the month.</p>
      <ul className="mt-4 border-b border-line">
        <OptionRow o={verdict.continue} tag="Keep promoting it" strong={verdict.verdict === "keep" || verdict.verdict === "too_early"} />
        {shown.map((o) => (
          <OptionRow
            key={o.product}
            o={o}
            strong={o.product === verdict.switch_to}
            tag={
              !o.fits_remaining_hours
                ? `Over your hours: needs ${Math.round(o.build_hours * 10) / 10} h`
                : o.product === verdict.switch_to
                  ? verdict.verdict === "pivot" ? "Switch to this" : "Launch this next"
                  : `Fits: ${Math.round(o.build_hours * 10) / 10} h to build`
            }
          />
        ))}
      </ul>
    </section>
  );
}

/** The sharing chain per hop: the model's estimate, with what was observed where there is any. */
export function SharingChain({ referral, product }: { referral: Referral; product: string }) {
  const hops = referral.by_hop;
  const observed = new Map((referral.observed?.by_hop ?? []).map((h) => [h.hop, h]));
  const H = 200;
  const pad = { l: 36, r: 16, t: 14, b: 28 };
  const top = niceMax(Math.max(...hops.map((h) => Math.max(h.recipients_p90, h.recipients, observed.get(h.hop)?.sent ?? 0))) * 1.05);
  const slot = (W - pad.l - pad.r) / hops.length;
  const y = (v: number) => H - pad.b - (v / top) * (H - pad.t - pad.b);
  const ticket = referral.per_ticket.find((t) => t.name === product);

  return (
    <section className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="display text-[28px] leading-none">Sharing chain</h2>
        <p className="eyebrow text-[10px]">Model estimate</p>
      </div>
      <p className="mt-2 text-[14px] text-muted">
        Hop 1 is your own messages. Each hop after is people reached by someone passing it on.
        {referral.drops_off_at_hop != null ? ` It drops off at hop ${referral.drops_off_at_hop}, where fewer than one person is expected.` : ""}
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label="People reached at each hop of the sharing chain">
        {[0, top / 2, top].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={LINE} />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={MUTED} className="font-mono">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {hops.map((h, i) => {
          const cx = pad.l + slot * (i + 0.5);
          const bw = Math.min(56, slot * 0.5);
          const obs = observed.get(h.hop);
          const faded = referral.drops_off_at_hop != null && h.hop >= referral.drops_off_at_hop;
          return (
            <g key={h.hop} opacity={faded ? 0.45 : 1}>
              <rect x={cx - bw / 2} y={y(h.recipients)} width={bw} height={Math.max(0, y(0) - y(h.recipients))} fill="var(--color-line)" stroke={INK} strokeWidth="1" />
              <line x1={cx} x2={cx} y1={y(h.recipients_p10)} y2={y(h.recipients_p90)} stroke={INK} strokeWidth="1" />
              <line x1={cx - 5} x2={cx + 5} y1={y(h.recipients_p90)} y2={y(h.recipients_p90)} stroke={INK} />
              {obs && <rect x={cx - bw / 2 - 4} y={y(obs.sent) - 2} width={bw + 8} height="4" fill={INK} />}
              <text x={cx} y={Math.min(y(h.recipients), y(h.recipients_p90), obs ? y(obs.sent) : Infinity) - 6} textAnchor="middle" fontSize="11" fill={INK} className="font-mono">
                {h.recipients >= 10 ? Math.round(h.recipients) : h.recipients.toFixed(1)}
              </text>
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill={MUTED} className="font-mono">
                Hop {h.hop}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-4 bg-line shadow-[inset_0_0_0_1px_var(--color-ink)]" /> Model: expected people reached (line: 80% range)</span>
        {referral.observed && <span className="inline-flex items-center gap-1.5"><span className="inline-block h-1 w-5 bg-ink" /> Observed: people reached</span>}
      </div>
      <dl className="mt-5 grid gap-4 border-y border-line py-4 sm:grid-cols-3">
        <div>
          <dt className="eyebrow text-[10px]">People each opener passes it to</dt>
          <dd className="mt-1 font-mono text-[20px] font-bold tabular-nums">{referral.r.toFixed(2)}</dd>
        </div>
        <div>
          <dt className="eyebrow text-[10px]">Extra buyers from hop 2 on</dt>
          <dd className="mt-1 font-mono text-[20px] font-bold tabular-nums">{referral.extra_buyers.toFixed(1)}</dd>
        </div>
        {ticket && (
          <div>
            <dt className="eyebrow text-[10px]">First sale, without / with sharing</dt>
            <dd className="mt-1 font-mono text-[20px] font-bold tabular-nums">
              {pct(ticket.p_first_sale_without)} / {pct(ticket.p_first_sale_with)}
            </dd>
          </div>
        )}
      </dl>
      {referral.observed && (
        <table className="mt-4 w-full font-mono text-[12px] tabular-nums">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-normal">Observed</th>
              <th className="py-1 text-right font-normal">Sent</th>
              <th className="py-1 text-right font-normal">Opened</th>
              <th className="py-1 text-right font-normal">Bought</th>
              <th className="py-1 text-right font-normal">Passed on</th>
              <th className="py-1 text-right font-normal">Model, people</th>
            </tr>
          </thead>
          <tbody>
            {referral.observed.by_hop.map((h) => (
              <tr key={h.hop} className="border-t border-line">
                <td className="py-1.5">Hop {h.hop}</td>
                <td className="py-1.5 text-right">{h.sent}</td>
                <td className="py-1.5 text-right">{h.opened}</td>
                <td className="py-1.5 text-right">{h.bought}</td>
                <td className="py-1.5 text-right">{h.reshared}</td>
                <td className="py-1.5 text-right text-muted">{(hops.find((x) => x.hop === h.hop)?.recipients ?? 0).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
