"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy, Link2, Mail, MessageCircle, Share2 } from "lucide-react";
import { useProfile } from "@/lib/profile/store";
import { TIES, summarise, toWarmNetwork, type FormResponse } from "@/lib/ask/form";
import { generateQuestions } from "@/lib/ask/questions";
import { socialStats, primarySocial } from "@/lib/socials/audience";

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

  async function create() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creator_name: profile.creator?.name ?? "", questions: generateQuestions(profile) }),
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

  const typicalViews = (() => {
    const primary = primarySocial(profile.socials ?? []);
    return primary ? socialStats(primary).median_views : null;
  })();
  const warm = toWarmNetwork(responses, ask?.reachable_contacts, typicalViews);

  if (!ask) {
    return (
      <div>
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

        <div className="mt-5 grid grid-cols-2 border-y border-line sm:grid-cols-4">
          <Tile label="Opened" value={String(ask.opens ?? 0)} />
          <Tile label="Answered" value={String(summary.n)} />
          <Tile label="Would buy" value={summary.n ? `${summary.would_buy_yes + summary.would_buy_maybe}/${summary.n}` : "—"} />
          <Tile label="Fair price" value={summary.median_price != null ? `$${summary.median_price}` : "—"} />
        </div>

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
              These answers adjust each idea&apos;s fit in step 3.
              {summary.topics[0] ? ` Most asked about: ${summary.topics[0].label}.` : ""}
              {summary.reviewers ? ` ${summary.reviewers} would review it free.` : ""}
            </p>
          </div>
        )}

        <div className="px-5 py-5">
          <label htmlFor="reachable" className="text-[14px] font-bold">
            How many people could you message directly about this?
          </label>
          <p className="mt-0.5 text-[13px] text-muted">Friends, family, coworkers, old classmates. A rough number is fine.</p>
          <div className="mt-3 flex items-center gap-3">
            <input
              id="reachable"
              type="number"
              inputMode="numeric"
              min={0}
              max={5000}
              value={ask.reachable_contacts ?? ""}
              onChange={(e) =>
                patchProfile({
                  ask: { ...ask, reachable_contacts: e.target.value === "" ? null : Math.max(0, Math.min(5000, Number(e.target.value))) },
                })
              }
              placeholder="e.g. 40"
              className="h-11 w-28 border-b-[1.5px] border-line bg-transparent font-mono text-[18px] font-medium outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-faint focus:border-ink focus-visible:outline-none"
            />
            {warm && (
              <p className="text-[12px] leading-5 text-muted">
                Model gets <span className="font-mono text-ink">{warm.reachable_contacts}</span> contacts
                {warm.close_contacts ? `, ${warm.close_contacts} close` : ""}
                {warm.acquaintance_contacts ? `, ${warm.acquaintance_contacts} acquaintances` : ""}, and{" "}
                <span className="font-mono text-ink">{Math.round(warm.known_personally_share * 100)}%</span> of launch reach
                who know you.
              </p>
            )}
          </div>
        </div>

        {responses.length > 0 && (
          <div className="border-t border-line px-5 py-5">
            <p className="eyebrow">Answers · newest first</p>
            <ul className="mt-3 space-y-3">
              {[...responses].reverse().slice(0, 8).map((r) => (
                <li key={r.id} className="animate-rise border-l-[3px] border-ink pl-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-bold">{r.first_name || "Someone"}</span>
                    <span className="font-mono text-[10px] tracking-[0.08em] text-muted uppercase">
                      {TIES.find((t) => t.value === r.tie)?.label}
                    </span>
                    <span
                      className={`px-1.5 font-mono text-[10px] tracking-[0.08em] uppercase ${
                        r.would_buy === "yes" ? "bg-ink text-white" : "shadow-[inset_0_0_0_1px_var(--color-line-strong)]"
                      }`}
                    >
                      {!r.would_buy ? "Skipped" : r.would_buy === "no" ? "Wouldn't buy" : `${r.would_buy}${r.price ? ` · $${r.price}` : ""}`}
                    </span>
                  </div>
                  {r.help_with && <p className="mt-1 text-[14px] leading-6 text-ink-soft">{r.help_with}</p>}
                  {r.vouch && <p className="mt-1 text-[14px] leading-6 italic">&ldquo;{r.vouch}&rdquo;</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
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
      <div className="mt-2 flex flex-wrap gap-2">
        {canShare && (
          <button
            type="button"
            onClick={() => navigator.share({ title: `Help ${name.split(" ")[0] || "me"} pick`, text, url }).catch(() => {})}
            className="btn btn-secondary btn-sm"
          >
            <Share2 className="size-3.5" strokeWidth={2.25} /> Share
          </button>
        )}
        <a href={`sms:?&body=${encodeURIComponent(text)}`} className="btn btn-secondary btn-sm">
          <MessageCircle className="size-3.5" strokeWidth={2.25} /> Text
        </a>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
          WhatsApp
        </a>
        <a
          href={`mailto:?subject=${encodeURIComponent("Quick favour: one minute")}&body=${encodeURIComponent(text)}`}
          className="btn btn-secondary btn-sm"
        >
          <Mail className="size-3.5" strokeWidth={2.25} /> Email
        </a>
      </div>
    </>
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
