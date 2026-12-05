"use client";

import { useEffect, useState } from "react";
import { hopWeight, type NetworkNode } from "@/lib/ask/form";

const COL_W = 180;
const ROW_H = 96;
const R = 26;

const HOP = ["You", "Your people", "Their people", "One more hop"];

type Point = { id: string; name: string; degree: number; parent: string | null; pending: boolean };

/**
 * The referral chain: a graph of who sent it to whom, then one tab per person
 * who answered, with every question and the answer they gave.
 */
export function NetworkSection({ you, nodes }: { you: string; nodes: NetworkNode[] }) {
  const [picked, setPicked] = useState<string | null>(nodes[0]?.id ?? null);
  useEffect(() => {
    if (picked && nodes.some((n) => n.id === picked)) return;
    setPicked(nodes[0]?.id ?? null);
  }, [nodes, picked]);

  const selected = nodes.find((n) => n.id === picked) ?? null;

  return (
    <section className="mt-14 w-full min-w-0">
      <h2 className="display text-[26px] leading-tight">Your network</h2>
      <p className="mt-1.5 mb-5 max-w-[560px] text-[14px] leading-6 text-muted">
        Lines are who passed the form on. A dashed name was mentioned and hasn&apos;t answered. Open a tab to read what someone said.
      </p>

      <div className="frame max-w-full">
        <div className="frame-inner">
          <div className="w-full min-w-0 overflow-hidden">
            <Graph you={you} nodes={nodes} picked={picked} onPick={setPicked} />
          </div>
          {nodes.length > 0 && (
            <>
              <div className="flex gap-1 overflow-x-auto border-b border-line px-3" role="tablist" aria-label="People in the network">
                {nodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    role="tab"
                    aria-selected={n.id === picked}
                    onClick={() => setPicked(n.id)}
                    className={`shrink-0 px-3 pt-2.5 pb-3 text-[14px] font-bold whitespace-nowrap ${n.id === picked ? "shadow-[inset_0_-2px_0_var(--color-ink)]" : "text-muted hover:text-ink"}`}
                  >
                    {n.name}
                    <span className="ml-1.5 font-mono text-[10px] font-medium tracking-wide">{HOP[n.degree] ?? `Hop ${n.degree}`}</span>
                  </button>
                ))}
              </div>
              {selected && <PersonTab you={you} node={selected} nodes={nodes} />}
            </>
          )}
          {nodes.length === 0 && (
            <p className="border-t border-line px-5 py-5 text-[14px] text-muted">People join the graph as they answer, and as they send it further.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function Graph({
  you,
  nodes,
  picked,
  onPick,
}: {
  you: string;
  nodes: NetworkNode[];
  picked: string | null;
  onPick: (id: string) => void;
}) {
  const points = place(you, nodes);
  const columns = [0, 1, 2, 3]
    .map((d) => points.filter((p) => p.degree === d))
    .filter((c) => c.length);
  const rows = Math.max(1, ...columns.map((c) => c.length));
  const width = Math.max(1, columns.length) * COL_W;
  const height = rows * ROW_H + 28;
  const pos = new Map<string, { x: number; y: number }>();
  columns.forEach((col, ci) => {
    const offset = ((rows - col.length) * ROW_H) / 2;
    col.forEach((p, ri) => pos.set(p.id, { x: ci * COL_W + COL_W / 2, y: 28 + offset + ri * ROW_H + ROW_H / 2 }));
  });

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="xMinYMid meet" role="img" aria-label="Referral network" className="block border-b border-line">
      {columns.map((col, ci) => (
        <text key={ci} x={ci * COL_W + COL_W / 2} y={16} textAnchor="middle" fill="currentColor" opacity={0.45} style={{ fontSize: 10, letterSpacing: "0.14em", fontWeight: 700 }}>
          {(HOP[col[0]?.degree ?? ci] ?? "").toUpperCase()}
        </text>
      ))}
      {points.map((p) => {
        if (!p.parent) return null;
        const from = pos.get(p.parent);
        const to = pos.get(p.id);
        if (!from || !to) return null;
        return (
          <line
            key={p.id}
            x1={from.x + R}
            y1={from.y}
            x2={to.x - R}
            y2={to.y}
            stroke="currentColor"
            strokeOpacity={0.45}
            strokeWidth={1.5}
            strokeDasharray={p.pending ? "4 4" : undefined}
          />
        );
      })}
      {points.map((p) => {
        const at = pos.get(p.id)!;
        const on = p.id === "you" || p.id === picked;
        const clickable = !p.pending && p.id !== "you";
        return (
          <g
            key={p.id}
            className={clickable ? "cursor-pointer" : undefined}
            onClick={clickable ? () => onPick(p.id) : undefined}
          >
            <circle cx={at.x} cy={at.y} r={R} fill={p.pending ? "transparent" : on ? "currentColor" : "white"} stroke="currentColor" strokeWidth={1.5} strokeDasharray={p.pending ? "4 4" : undefined} opacity={p.pending ? 0.4 : 1} />
            <text x={at.x} y={at.y + R + 16} textAnchor="middle" fill="currentColor" opacity={p.pending ? 0.45 : 1} style={{ fontSize: 13, fontWeight: 700 }}>
              {clip(p.name, 16)}
            </text>
            {p.pending && (
              <text x={at.x} y={at.y + 4} textAnchor="middle" fill="currentColor" opacity={0.4} style={{ fontSize: 9, letterSpacing: "0.08em" }}>
                WAITING
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function place(you: string, nodes: NetworkNode[]): Point[] {
  const points: Point[] = [{ id: "you", name: you, degree: 0, parent: null, pending: false }];
  for (const n of nodes) points.push({ id: n.id, name: n.name, degree: n.degree, parent: n.parent, pending: false });
  for (const n of nodes) {
    if (n.degree >= 3) continue;
    for (const name of n.intros) {
      const key = name.trim().toLowerCase();
      if (!key) continue;
      const already = nodes.some((c) => c.parent === n.id && c.name.trim().toLowerCase() === key);
      if (already) continue;
      points.push({ id: `wait-${n.id}-${key}`, name: name.trim(), degree: n.degree + 1, parent: n.id, pending: true });
    }
  }
  return points;
}

function PersonTab({ you, node, nodes }: { you: string; node: NetworkNode; nodes: NetworkNode[] }) {
  const via = node.parent === "you" ? you : (nodes.find((p) => p.id === node.parent)?.name ?? "someone");
  return (
    <div className="px-5 py-5">
      <p className="eyebrow">{HOP[node.degree] ?? `Hop ${node.degree}`}</p>
      <h3 className="display mt-1 text-[28px] leading-none">{node.name}</h3>
      <p className="mt-2 text-[14px] text-muted">
        {node.degree === 1 ? "Answered your link." : `Heard about it through ${via}.`}
        {node.passed_on ? " Sent it further." : ""}
        {node.intros.length ? ` Named ${node.intros.join(", ")}.` : ""}
      </p>
      <PersonReach node={node} />
      <dl className="mt-5 border-t border-line">
        {node.said.map((s) => (
          <div key={s.question} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6">
            <dt className="text-[13px] leading-5 text-muted">{s.question}</dt>
            <dd className="text-[15px] leading-6 font-semibold">{s.answer}</dd>
          </div>
        ))}
      </dl>
      {!node.said.length && <p className="mt-4 text-[14px] text-muted">They answered, and didn&apos;t leave anything we can show.</p>}
    </div>
  );
}

/** Whether the creator can reach this person, and how the model counts them. */
function PersonReach({ node }: { node: NetworkNode }) {
  const w = hopWeight(node);
  const named = node.intros.map((n, i) => ({ name: n, contact: node.intro_contacts?.[i] ?? null }));
  return (
    <div className="mt-4 bg-sidebar px-4 py-3 text-[14px] leading-6 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <p>
        <span className="font-bold">
          In the model: {w.label}
          {w.rate !== "chain" && w.rate !== "not counted" ? ` (${w.rate})` : ""}
        </span>
        <span className="text-muted"> · {w.why}</span>
      </p>
      {node.contact && (
        <p className="mt-1">
          Reach them: <span className="font-mono text-[13px]">{node.contact}</span>
        </p>
      )}
      {named.some((x) => x.contact) && (
        <p className="mt-1">
          {named
            .filter((x) => x.contact)
            .map((x) => `${x.name}: `)
            .map((label, i) => (
              <span key={i} className="mr-3">
                {label}
                <span className="font-mono text-[13px]">{named.filter((x) => x.contact)[i].contact}</span>
              </span>
            ))}
          <span className="text-muted">(given by {node.name}, so you can message them, as an acquaintance)</span>
        </p>
      )}
    </div>
  );
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
