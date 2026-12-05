"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, Check, ChevronDown, Copy, Link2, Mail, Share2 } from "lucide-react";
import { useProfile } from "@/lib/profile/store";
import { hopWeight, reachOf, summarise, type FormResponse, type NetworkNode } from "@/lib/ask/form";
import { generateQuestions, pitchFrom, reachTarget } from "@/lib/ask/questions";
import { buildModelInput } from "@/lib/model/input";

const POLL_MS = 5000;

/**
 * Step 2, people who know you: the link, then what the model gets from it
 * (who you can message, who opted in, who's only reachable through someone),
 * then the network as a tree you can open person by person.
 */
export function AskYourPeople() {
  const { profile, patchProfile } = useProfile();
  const ask = profile.ask ?? null;
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  const responses = ask?.responses ?? [];
  const summary = summarise(responses);
  const shareUrl = ask ? `${origin}${ask.share_path}` : "";
  const [network, setNetwork] = useState<NetworkNode[]>([]);

  async function create() {
    const questions = generateQuestions(profile);
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creator_name: profile.creator?.name ?? "", questions, reach_target: profile.reach_target ?? null, pitch: pitchFrom(profile) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't make the form.");
      patchProfile({
        ask: {
          form_id: body.id,
          secret: body.secret,
          share_path: body.share_path,
          created_at: new Date().toISOString(),
          reachable_contacts: ask?.reachable_contacts ?? null,
          responses: [],
          opens: 0,
          has_intro: questions.some((q) => q.kind === "intro"),
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't make the form.");
    } finally {
      setCreating(false);
    }
  }

  // Poll for new answers while the step is open.
  const refresh = useCallback(async () => {
    if (!ask) return;
    try {
      const res = await fetch(`/api/forms/${ask.form_id}/responses`, { headers: { "x-form-secret": ask.secret } });
      if (!res.ok) return;
      const body = (await res.json()) as { opens: number; responses: FormResponse[] };
      if (body.responses.length !== responses.length || body.opens !== ask.opens) {
        patchProfile({ ask: { ...ask, responses: body.responses, opens: body.opens } });
      }
      const net = await fetch(`/api/forms/${ask.form_id}/network`, { headers: { "x-form-secret": ask.secret } });
      if (net.ok) {
        const graph = (await net.json()) as { nodes: NetworkNode[] };
        setNetwork(graph.nodes);
        if (JSON.stringify(graph.nodes) !== JSON.stringify(ask.network ?? [])) {
          patchProfile({ ask: { ...ask, responses: body.responses, opens: body.opens, network: graph.nodes } });
        }
      }
    } catch {
      /* offline: keep what we have */
    }
  }, [ask, responses.length, patchProfile]);

  useEffect(() => {
    if (!ask) return;
    void refresh();
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [ask, refresh]);

  const pitchKey = JSON.stringify(pitchFrom(profile));
  useEffect(() => {
    if (!ask || pitchKey === '{"role":null,"built":null,"offer":null,"price":null}') return;
    void fetch(`/api/forms/${ask.form_id}/pitch`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-form-secret": ask.secret },
      body: pitchKey,
    });
  }, [ask?.form_id, ask?.secret, pitchKey]);

  const nodes = network.length ? network : (ask?.network ?? []);
  const you = (profile.creator?.name ?? "You").split(/\s+/)[0] || "You";

  if (!ask) {
    return (
      <div className="frame animate-rise">
        <div className="frame-inner px-5 py-5">
          <ReachTarget />
          <button type="button" onClick={create} disabled={creating} className="btn btn-primary mt-5 h-12 px-5 text-[15px]">
            <Link2 className="size-4" strokeWidth={2.25} />
            {creating ? "Making your link…" : "Make your link"}
          </button>
          <p className="mt-3 text-[13px] leading-5 text-muted">
            {generateQuestions(profile).length} taps, about a minute.
          </p>
          {error && <p className="mt-2 text-[13px] font-medium text-danger">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Reach profile={profile} nodes={nodes} onReachable={(n) => patchProfile({ ask: { ...ask, reachable_contacts: n } })} />

      <div className="frame">
        <div className="frame-inner px-5 py-5">
          <div className="flex items-center justify-between gap-3">
            <p className="eyebrow">Your link · {ask.opens ?? 0} opened · {summary.n} answered</p>
            <a href={`/ask/${ask.form_id}`} target="_blank" rel="noreferrer" className="eyebrow inline-flex items-center gap-1 hover:text-ink">
              Preview <ArrowUpRight className="size-3" />
            </a>
          </div>
          <ShareBar url={shareUrl} name={profile.creator?.name ?? ""} />
          {!ask.has_intro && (
            <div className="mt-4 border-t border-line pt-4">
              <p className="text-[13px] leading-5">
                <span className="font-bold">This link doesn&apos;t ask for intros.</span> Add who you want to reach.
              </p>
              <ReachTarget compact />
              <button type="button" onClick={create} disabled={creating || !reachTarget(profile)} className="btn btn-primary btn-sm mt-3">
                {creating ? "Making…" : "Make a new link"}
              </button>
            </div>
          )}
        </div>
      </div>

      <Tree you={you} nodes={nodes} />
      <Demand summary={summary} />
    </div>
  );
}

/** The three numbers the model takes from this step, exactly as it will read them. */
function Reach({
  profile,
  nodes,
  onReachable,
}: {
  profile: ReturnType<typeof useProfile>["profile"];
  nodes: NetworkNode[];
  onReachable: (n: number | null) => void;
}) {
  const ask = profile.ask!;
  const wn = buildModelInput(profile).profile.warm_network as
    | { reachable_contacts: number; referral?: { opted_in_contacts: number } | null }
    | undefined;
  const { chain } = reachOf(ask.responses ?? [], nodes);
  return (
    <div className="cut grid grid-cols-3 bg-ink text-white">
      <Stat label="You can message" value={wn?.reachable_contacts ?? 0} />
      <Stat label="Want it at launch" value={wn?.referral?.opted_in_contacts ?? 0} />
      <Stat label="Only through others" value={chain} />
      <label className="col-span-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/15 px-5 py-3 text-[13px] text-white/70">
        People you could text or DM yourself
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={5000}
          value={ask.reachable_contacts ?? ""}
          onChange={(e) => onReachable(e.target.value === "" ? null : Math.max(0, Math.min(5000, Number(e.target.value))))}
          placeholder={profile.warm_network?.reachable_contacts ? String(profile.warm_network.reachable_contacts) : "e.g. 40"}
          aria-label="People you could message directly"
          className="h-8 w-20 border-b border-white/40 bg-transparent font-mono text-[16px] text-white outline-none placeholder:text-white/30 focus:border-white"
        />
      </label>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-5 pt-5 pb-4">
      <p className="eyebrow text-white/50">{label}</p>
      <p className="display mt-1 text-[36px] leading-none tabular-nums sm:text-[44px]">{value}</p>
    </div>
  );
}

type Row = { node: NetworkNode | null; name: string; depth: number; key: string; via: string; contact: string | null };

/** The network as an indented tree: you, who answered, who they sent it to, and anyone named who hasn't answered yet. */
function Tree({ you, nodes }: { you: string; nodes: NetworkNode[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const rows: Row[] = [];
  const walk = (parent: string, depth: number, via: string) => {
    for (const n of nodes.filter((x) => x.parent === parent)) {
      rows.push({ node: n, name: n.name, depth, key: n.id, via, contact: n.contact });
      walk(n.id, depth + 1, n.name);
      n.intros.forEach((name, i) => {
        const answered = nodes.some((c) => c.parent === n.id && c.name.trim().toLowerCase() === name.trim().toLowerCase());
        if (!answered) rows.push({ node: null, name, depth: depth + 1, key: `${n.id}-${i}`, via: n.name, contact: n.intro_contacts?.[i] ?? null });
      });
    }
  };
  walk("you", 1, you);

  return (
    <div className="frame">
      <div className="frame-inner">
        <div className="flex items-baseline justify-between gap-3 px-5 pt-5 pb-3">
          <p className="eyebrow">Your network</p>
        </div>
        <ul className="border-t border-line">
          <li className="flex items-center gap-3 px-5 py-3">
            <span className="cut-xs grid size-7 place-items-center bg-ink text-[12px] font-bold text-white">{you[0]}</span>
            <span className="text-[15px] font-bold">{you}</span>
          </li>
          {rows.map((r) => (
            <TreeRow key={r.key} row={r} open={open === r.key} onToggle={() => setOpen((o) => (o === r.key ? null : r.key))} />
          ))}
        </ul>
        {!rows.length && <p className="border-t border-line px-5 py-4 text-[14px] text-muted">No answers yet.</p>}
      </div>
    </div>
  );
}

const TIE_SHORT: Record<string, string> = { close: "Close", friend: "Friend", acquaintance: "Met", follower: "Follows you" };
const WANT: Record<string, { label: string; on: boolean }> = {
  yes: { label: "Would buy", on: true },
  maybe: { label: "Maybe", on: false },
  no: { label: "Not for them", on: false },
};

function TreeRow({ row, open, onToggle }: { row: Row; open: boolean; onToggle: () => void }) {
  const n = row.node;
  const pad = { paddingLeft: 20 + row.depth * 22 };
  const reachable = Boolean(row.contact) || (n?.degree === 1 && n.tie !== "follower");
  const tag = reachable ? "Can message" : "Through " + row.via;
  if (!n) {
    return (
      <li className="flex items-center gap-3 border-t border-line py-2.5 pr-5 text-muted" style={pad}>
        <span className="size-2.5 shrink-0 rounded-full border border-dashed border-current" />
        <span className="min-w-0 flex-1 truncate text-[14px]">
          {row.name} <span className="text-[12px]">· named by {row.via}, hasn&apos;t answered</span>
        </span>
        <Chip on={reachable}>{tag}</Chip>
      </li>
    );
  }
  const want = n.would_buy ? WANT[n.would_buy] : null;
  const w = hopWeight(n);
  return (
    <li className="border-t border-line">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 py-2.5 pr-5 text-left hover:bg-hover" style={pad}>
        <span className={`size-2.5 shrink-0 rounded-full ${want?.on ? "bg-ink" : "border border-ink"}`} />
        <span className="min-w-0 flex-1 truncate text-[15px] font-bold">
          {n.name}
          <span className="ml-2 text-[12px] font-medium text-muted">
            {n.degree === 1 ? (n.tie ? TIE_SHORT[n.tie] : "") : `via ${row.via}`}
            {want ? ` · ${want.label}` : ""}
            {n.price ? ` · $${n.price}` : ""}
          </span>
        </span>
        {row.contact && <Mail className="size-3.5 shrink-0 text-muted" strokeWidth={2.25} aria-label="Left a phone or email" />}
        <Chip on={reachable}>{tag}</Chip>
        <ChevronDown className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2.25} />
      </button>
      {open && (
        <div className="bg-sidebar pb-4 pr-5 text-[14px]" style={pad}>
          <p className="pt-3 text-[13px] leading-5 text-muted">
            <span className="font-bold text-ink">
              {w.label}
              {w.rate !== "chain" && w.rate !== "not counted" ? ` (${w.rate})` : ""}.
            </span>{" "}
            {w.why}
          </p>
          {row.contact && (
            <p className="mt-2">
              Reach them: <span className="font-mono text-[13px]">{row.contact}</span>
            </p>
          )}
          {n.intros.some((_, i) => n.intro_contacts?.[i]) && (
            <p className="mt-1 text-[13px]">
              {n.intros.map((name, i) =>
                n.intro_contacts?.[i] ? (
                  <span key={name} className="mr-3">
                    {name}: <span className="font-mono">{n.intro_contacts[i]}</span>
                  </span>
                ) : null,
              )}
            </p>
          )}
          <dl className="mt-3 space-y-2">
            {n.said.map((s) => (
              <div key={s.question} className="grid gap-0.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[13px] leading-5 text-muted">{s.question}</dt>
                <dd className="leading-5 font-semibold">{s.answer}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </li>
  );
}

function Chip({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      className={`hidden shrink-0 px-2 py-0.5 font-mono text-[10px] tracking-wide uppercase sm:inline ${on ? "bg-ink text-white" : "text-muted shadow-[inset_0_0_0_1px_var(--color-line)]"}`}
    >
      {children}
    </span>
  );
}

/** What the answers say about the product ideas: who'd pay, and the price they named. */
function Demand({ summary }: { summary: ReturnType<typeof summarise> }) {
  if (!summary.products.length) return null;
  return (
    <div className="frame">
      <div className="frame-inner px-5 py-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="eyebrow">Would they pay?</p>
          <p className="font-mono text-[12px] text-muted">
            {summary.median_price != null ? `fair price $${summary.median_price}` : ""}
            {summary.reviewers ? ` · ${summary.reviewers} would review it` : ""}
          </p>
        </div>
        <ul className="mt-4 space-y-2.5">
          {summary.products.map((p) => (
            <li key={p.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] items-center gap-3">
              <span className="truncate text-[13px] font-semibold" title={p.name}>
                {p.name}
              </span>
              <span className="flex h-2 bg-line">
                <span className="h-full bg-ink" style={{ width: `${(p.yes / p.answered) * 100}%` }} />
                <span className="h-full bg-ink/35" style={{ width: `${(p.maybe / p.answered) * 100}%` }} />
              </span>
              <span className="text-right font-mono text-[11px] whitespace-nowrap text-muted tabular-nums">
                {p.yes} yes · {p.maybe} maybe
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Who the creator wants to reach. The form asks friends to name people like this. */
function ReachTarget({ compact }: { compact?: boolean }) {
  const { profile, patchProfile } = useProfile();
  const suggested = reachTarget({ ...profile, reach_target: null });
  return (
    <label className="block">
      {!compact && <span className="block text-[14px] font-bold">Who do you want to reach?</span>}
      <input
        value={profile.reach_target ?? ""}
        onChange={(e) => patchProfile({ reach_target: e.target.value.slice(0, 80) })}
        placeholder={suggested ? `e.g. ${suggested}` : "e.g. students going to their first hackathon"}
        aria-label="Who you want to reach"
        className="mt-2 h-11 w-full border-b-[1.5px] border-line bg-transparent text-[15px] outline-none placeholder:text-faint focus:border-ink focus-visible:outline-none"
      />
    </label>
  );
}

function ShareBar({ url, name }: { url: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && "share" in navigator), []);
  const text = `Hey! I'm working out the first thing I could sell online. Would you tap through a few quick questions for me? Takes a minute: ${url}`;

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <>
      <div className="mt-2 flex items-stretch">
        <span className="flex min-w-0 flex-1 items-center bg-sidebar px-3 font-mono text-[13px] shadow-[inset_0_0_0_1px_var(--color-line)]">
          <span className="truncate">{url || "…"}</span>
        </span>
        <button type="button" onClick={copy} className="btn btn-primary btn-sm h-10 w-[96px] [clip-path:none]">
          {copied ? <Check className="size-3.5" strokeWidth={3} /> : <Copy className="size-3.5" strokeWidth={2.25} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {canShare && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigator.share({ title: `Help ${name.split(" ")[0] || "me"} pick`, text, url }).catch(() => {})}
            className="btn btn-secondary btn-sm"
          >
            <Share2 className="size-3.5" strokeWidth={2.25} /> Share
          </button>
        </div>
      )}
    </>
  );
}

