"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy, Link2, Share2 } from "lucide-react";
import { useProfile } from "@/lib/profile/store";
import { summarise, type FormResponse, type NetworkNode } from "@/lib/ask/form";
import { NetworkSection } from "./NetworkGraph";
import { generateQuestions, pitchFrom, reachTarget } from "@/lib/ask/questions";

const POLL_MS = 5000;

/**
 * Step 2: make a shareable form, send it through the creator's usual channels,
 * and watch answers arrive. The answers become the model's warm network.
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

  if (!ask) {
    return (
      <div>
        <ReachTarget />
        <button
          type="button"
          onClick={create}
          disabled={creating}
          className="group flex w-full items-center gap-4 border-[1.5px] border-dashed border-line-strong/30 px-5 py-5 text-left transition-colors hover:border-ink hover:bg-sidebar disabled:cursor-wait"
        >
          <span className="cut-xs grid size-10 shrink-0 place-items-center bg-ink text-white">
            <Link2 className="size-4" strokeWidth={2.25} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">{creating ? "Making your form…" : "Make your form"}</span>
            {reachTarget(profile) && (
              <span className="mt-0.5 block text-[13px] font-semibold">
                It asks each friend who they know among {reachTarget(profile)}, and if they&apos;d introduce you.
              </span>
            )}
            <span className="mt-0.5 block text-[13px] text-muted">
              About {generateQuestions(profile).length} multiple-choice questions written for you: how they know you, what
              they&apos;d come to you for, which of your ideas they&apos;d pay for, and at what price. All taps, about a minute.
            </span>
          </span>
        </button>
        {error && <p className="mt-2 text-[13px] font-medium text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <>
    <div className="frame animate-rise">
      <div className="frame-inner">
        <div className="px-5 pt-5">
          <div className="flex items-center justify-between gap-3">
            <p className="eyebrow">Your link</p>
            <a
              href={`/ask/${ask.form_id}`}
              target="_blank"
              rel="noreferrer"
              className="eyebrow inline-flex items-center gap-1 hover:text-ink"
            >
              Preview form <ArrowUpRight className="size-3" />
            </a>
          </div>
          <ShareBar url={shareUrl} name={profile.creator?.name ?? ""} />
          {/^https?:\/\/(localhost|127\.0\.0\.1)/.test(origin) && (
            <p className="mt-2 text-[12px] leading-5 text-muted">
              Phones can&apos;t open <span className="font-mono">localhost</span>. To test on the venue wifi, open this app
              from your laptop&apos;s network address (like <span className="font-mono">http://192.168.x.x:3000</span>)
              and copy the link from there.
            </p>
          )}
        </div>

        {!ask.has_intro && (
          <div className="mx-5 mt-4 space-y-3 bg-sidebar px-4 py-3">
            <p className="text-[13px] leading-5">
              <span className="font-bold">This link doesn&apos;t ask for intros yet.</span> Say who you want to reach and make a new link, so friends can name
              people they&apos;d introduce you to.
            </p>
            <ReachTarget compact />
            <button type="button" onClick={create} disabled={creating || !reachTarget(profile)} className="btn btn-primary btn-sm">
              {creating ? "Making…" : "Make a new link"}
            </button>
          </div>
        )}

        <PeopleBoard
          summary={summary}
          opens={ask.opens ?? 0}
          reachable={ask.reachable_contacts ?? null}
          onReachable={(n) => patchProfile({ ask: { ...ask, reachable_contacts: n } })}
        />
      </div>
    </div>
    <NetworkSection you={(profile.creator?.name ?? "You").split(/\s+/)[0] || "You"} nodes={network.length ? network : (ask.network ?? [])} />
  </>
  );
}

/** Who the creator wants to reach. The form asks friends to name people like this. */
function ReachTarget({ compact }: { compact?: boolean }) {
  const { profile, patchProfile } = useProfile();
  const suggested = reachTarget({ ...profile, reach_target: null });
  return (
    <label className={`block ${compact ? "" : "mb-4"}`}>
      {!compact && <span className="block text-[14px] font-bold">Who do you want to reach?</span>}
      {!compact && (
        <span className="mt-0.5 block text-[13px] text-muted">The people your product is for. Your friends will tell you who they know among them.</span>
      )}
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

/** Link, then People plus one tab per person who filled the form. The loop lives on their tab. */
function PeopleBoard({
  summary,
  opens,
  reachable,
  onReachable,
}: {
  summary: ReturnType<typeof summarise>;
  opens: number;
  reachable: number | null;
  onReachable: (n: number | null) => void;
}) {
  return (
    <div className="mt-5">
      <PeopleSummary summary={summary} opens={opens} reachable={reachable} onReachable={onReachable} />
    </div>
  );
}

function PeopleSummary({
  summary,
  opens,
  reachable,
  onReachable,
}: {
  summary: ReturnType<typeof summarise>;
  opens: number;
  reachable: number | null;
  onReachable: (n: number | null) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-2 border-b border-line sm:grid-cols-5">
        <Tile label="Opened" value={String(opens)} />
        <Tile label="Answered" value={String(summary.n)} />
        <Tile label="Would buy" value={summary.n ? `${summary.would_buy_yes + summary.would_buy_maybe}/${summary.n}` : "—"} />
        <Tile label="Fair price" value={summary.median_price != null ? `$${summary.median_price}` : "—"} />
        <Tile label="Intros" value={String(summary.intro_names)} />
      </div>

      {summary.n === 0 && <p className="px-5 py-5 text-[14px] text-muted">Answers show up here, one tab per person.</p>}

      {summary.products.length > 0 && (
        <div className="border-b border-line px-5 py-5">
          <p className="eyebrow">Would pay for it</p>
          <ul className="mt-3 space-y-2.5">
            {summary.products.map((p) => (
              <li key={p.name} className="flex items-center gap-3">
                <span className="w-[45%] min-w-0 truncate text-[13px] font-semibold" title={p.name}>
                  {p.name}
                </span>
                <span className="flex h-2 flex-1 bg-line">
                  <span className="h-full bg-ink" style={{ width: `${(p.yes / p.answered) * 100}%` }} />
                  <span className="h-full bg-ink/35" style={{ width: `${(p.maybe / p.answered) * 100}%` }} />
                </span>
                <span className="w-20 shrink-0 text-right font-mono text-[11px] text-muted tabular-nums">
                  {p.yes} yes · {p.maybe} maybe
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted">
            These are ideas already on the profile when the link was made. They adjust each idea&apos;s fit in step 3. The model has not picked a product yet.
            {summary.topics[0] ? ` Most asked about: ${summary.topics[0].label}.` : ""}
            {summary.reviewers ? ` ${summary.reviewers} would review it free.` : ""}
          </p>
        </div>
      )}

      <div className="px-5 py-5">
        <label htmlFor="reachable" className="text-[14px] font-bold">
          How many people could you message directly?
        </label>
        <p className="mt-0.5 text-[13px] text-muted">Friends, family, coworkers, old classmates. A rough number is fine.</p>
        <input
          id="reachable"
          type="number"
          inputMode="numeric"
          min={0}
          max={5000}
          value={reachable ?? ""}
          onChange={(e) => onReachable(e.target.value === "" ? null : Math.max(0, Math.min(5000, Number(e.target.value))))}
          placeholder="e.g. 40"
          className="mt-2 h-11 w-28 border-b-[1.5px] border-line bg-transparent font-mono text-[18px] font-medium outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-faint focus:border-ink focus-visible:outline-none"
        />
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-line px-5 py-4 even:border-l sm:border-l sm:first:border-l-0">
      <p className="eyebrow">{label}</p>
      <p className="display mt-1 text-[26px] leading-8 tabular-nums">{value}</p>
    </div>
  );
}
