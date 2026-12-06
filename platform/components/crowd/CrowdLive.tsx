"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Logo } from "@/components/shell/Logo";
import { createAsk } from "@/lib/ask/create";
import { screenText, summarise, type FormResponse, type NetworkNode } from "@/lib/ask/form";
import { keepChoice } from "@/lib/build/context";
import { money, pct } from "@/lib/model/format";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile, TopPick } from "@/lib/profile/types";

/** New answers are fetched this often while the page is open. */
const POLL_MS = 5000;
/** The model reruns at most this often (one run takes 20 to 30 s), and only when the count changed. */
const RERUN_MS = 30000;

type Snapshot = { answers: number; best: TopPick | null; fastest: TopPick | null };
const baselineKey = (formId: string) => `firstdollar:crowd-baseline:${formId}`;
const days = (d: number) => (d < 1 ? "Under 1" : String(Math.round(d)));

/**
 * The live crowd demo. Makes (or reuses) the loaded creator's form, shows it as
 * a QR code, polls the answers every 5 s, and reruns the model on them: never
 * two runs at once, never two starts within 30 s, and only when the number of
 * answers changed since the last run. The run is saved on the profile, so step 3
 * (also in another tab) shows the same numbers.
 */
export function CrowdLive({ baseUrl }: { baseUrl: string | null }) {
  const { profile, patchProfile, completeStep, ready } = useProfile();
  const ask = profile.ask ?? null;
  const latest = useRef<ModelProfile>(profile);
  latest.current = profile;

  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const base = (baseUrl || origin).replace(/\/+$/, "");
  const url = ask && base ? `${base}${ask.share_path}` : "";

  // ---- the form: reuse the profile's, else make a demo one ----
  const creating = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const hasCreator = Boolean(profile.creator?.name && profile.candidate_products?.length);
  async function makeForm() {
    if (creating.current) return;
    creating.current = true;
    setFormError(null);
    try {
      patchProfile({ ask: await createAsk(latest.current, { demo: true }), model_run: null });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Couldn't make the form.");
    } finally {
      creating.current = false;
    }
  }
  useEffect(() => {
    if (ready && hasCreator && !ask) void makeForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hasCreator, ask?.form_id]);
  // The form is step 2's output: open the path up to step 3, so "Open step 3" isn't gated.
  useEffect(() => {
    if (!ready || !ask) return;
    completeStep("about");
    completeStep("people");
  }, [ready, ask?.form_id, completeStep]);

  // ---- QR code, drawn here (no outside service) ----
  const [svg, setSvg] = useState("");
  useEffect(() => {
    if (!url) return;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" })
      .then(setSvg)
      .catch(() => setSvg(""));
  }, [url]);

  // ---- poll the answers ----
  useEffect(() => {
    if (!ask?.form_id) return;
    let stopped = false;
    const poll = async () => {
      const a = latest.current.ask;
      if (!a) return;
      try {
        const res = await fetch(`/api/forms/${a.form_id}/responses`, { headers: { "x-form-secret": a.secret }, cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { opens: number; responses: FormResponse[] };
        const net = await fetch(`/api/forms/${a.form_id}/network`, { headers: { "x-form-secret": a.secret }, cache: "no-store" });
        const nodes = net.ok ? ((await net.json()) as { nodes: NetworkNode[] }).nodes : (a.network ?? []);
        const cur = latest.current.ask;
        if (stopped || !cur || cur.form_id !== a.form_id) return;
        const changed =
          body.responses.length !== (cur.responses?.length ?? 0) ||
          body.opens !== (cur.opens ?? 0) ||
          JSON.stringify(nodes) !== JSON.stringify(cur.network ?? []);
        if (changed) patchProfile({ ask: { ...cur, responses: body.responses, opens: body.opens, network: nodes } });
      } catch {
        /* offline for a moment: keep what we have */
      }
    };
    void poll();
    const t = setInterval(poll, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [ask?.form_id, patchProfile]);

  // ---- rerun the model, throttled ----
  const responses = ask?.responses ?? [];
  const count = responses.length;
  const run = profile.model_run ?? null;
  const running = useRef(false);
  const lastStart = useRef(0);
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const [baseline, setBaseline] = useState<Snapshot | null>(null);
  useEffect(() => {
    if (!ask?.form_id) return;
    try {
      const raw = localStorage.getItem(baselineKey(ask.form_id));
      setBaseline(raw ? (JSON.parse(raw) as Snapshot) : null);
    } catch {
      setBaseline(null);
    }
  }, [ask?.form_id]);

  async function rerun() {
    const p = latest.current;
    if (running.current || !p.ask) return;
    running.current = true;
    lastStart.current = Date.now();
    setBusy(true);
    setRunError(null);
    const answers = p.ask.responses?.length ?? 0;
    const formId = p.ask.form_id;
    try {
      const res = await fetch("/api/recommend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "The model didn't run.");
      const cur = latest.current;
      if (cur.ask?.form_id !== formId) return;
      patchProfile({
        ...(body.candidates?.length ? { candidate_products: body.candidates } : {}),
        ...(body.ai_extract ? { ai_extract: body.ai_extract } : {}),
        model_run: {
          result: body.result,
          engine_ms: body.engine_ms,
          ran_at: new Date().toISOString(),
          answers,
          top3: body.top3,
          note: body.note,
          best: body.best ?? null,
          fastest: body.fastest ?? null,
          chosen: keepChoice(cur.model_run?.chosen, body.top3 ?? []),
        },
      });
      // "Before the crowd": the first run on this form.
      const key = baselineKey(formId);
      if (!localStorage.getItem(key)) {
        const snap: Snapshot = { answers, best: body.best ?? null, fastest: body.fastest ?? null };
        localStorage.setItem(key, JSON.stringify(snap));
        setBaseline(snap);
      }
    } catch (err) {
      setRunError(err instanceof Error ? err.message : "The model didn't run.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const stale = Boolean(ask) && (!run || run.answers !== count);
  const waitMs = Math.max(0, lastStart.current + RERUN_MS - now);
  useEffect(() => {
    if (!ready || !ask || !stale || running.current) return;
    if (Date.now() - lastStart.current < RERUN_MS) return;
    void rerun();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ask?.form_id, stale, now]);

  // ---- screen ----
  if (!ready) return <Frame />;
  if (!hasCreator) {
    return (
      <Frame>
        <h1 className="display text-[56px] leading-none">Load a creator first.</h1>
        <p className="mt-5 text-[18px] text-muted">
          Open <span className="font-mono">/about?demo</span> in this browser, press Load Seif, then come back here.
        </p>
        <Link href="/about?demo" className="btn btn-primary mt-8 h-12 px-6 text-[15px]">
          Go to About you <ArrowRight className="size-4" strokeWidth={2.5} />
        </Link>
      </Frame>
    );
  }

  const summary = summarise(responses);
  const best = run?.best ?? null;
  // ai leaves fastest null when the best pick is also the fastest: show that, not a loading card.
  const fastest = run?.fastest ?? (run ? best : null);
  const ranAgo = run ? Math.max(0, Math.round((now - new Date(run.ran_at).getTime()) / 1000)) : null;
  const name = (profile.creator?.name ?? "").split(/\s+/)[0] || "them";
  const recent = responses.slice(-6).reverse();

  return (
    <Frame>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
        {/* Left: scan to answer */}
        <div>
          <p className="eyebrow">Scan to help {name} pick</p>
          <div className="mt-4 aspect-square w-full max-w-[440px] bg-white p-3 shadow-frame [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="mt-4 font-mono text-[15px] break-all">{url || "Making the link…"}</p>
          {/* Only a localhost link needs PUBLIC_BASE_URL; a deployed origin (Railway) is already public. */}
          {!baseUrl && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/.test(base) && (
            <p className="mt-2 text-[13px] text-danger">PUBLIC_BASE_URL is not set: phones can&apos;t open a localhost link.</p>
          )}
          {formError && <p className="mt-2 text-[13px] text-danger">{formError}</p>}
          {ask && !ask.demo && (
            <p className="mt-3 text-[13px] text-muted">
              This is {name}&apos;s regular link (no live-demo note on the form).{" "}
              <button type="button" onClick={() => window.confirm("Make a fresh demo form? This link and its answers stay on the server, but the screen switches to the new one.") && void makeForm()} className="underline">
                Make a demo form
              </button>
            </p>
          )}
        </div>

        {/* Right: what the crowd changed */}
        <div className="min-w-0">
          <p className="display text-[88px] leading-none tabular-nums">{count}</p>
          <p className="mt-2 text-[20px] font-bold">{count === 1 ? "answer so far" : "answers so far"}</p>
          <p className="mt-1 text-[14px] text-muted tabular-nums">
            {ask?.opens ?? 0} opened · {summary.would_buy_yes} would buy · {summary.would_buy_maybe} maybe
          </p>

          <div className="mt-8 grid gap-4 xl:grid-cols-2">
            <PickCard label="Best pick" pick={best} before={baseline?.best ?? null} />
            <PickCard label="Fastest first dollar" pick={fastest} before={baseline?.fastest ?? null} />
          </div>

          <p className="mt-4 text-[13px] text-muted tabular-nums">
            {busy
              ? `Rerunning the model with ${latest.current.ask?.responses?.length ?? count} answers…`
              : runError
                ? `The model didn't run: ${screenText(runError)}`
                : run
                  ? `Model ran ${ranAgo} s ago with ${run.answers ?? 0} answers.` +
                    (stale ? (waitMs > 0 ? ` New answers: rerunning in ${Math.ceil(waitMs / 1000)} s.` : " New answers: rerunning…") : " Reruns when new answers arrive, at most every 30 s.")
                  : "First run of the model…"}
            {baseline ? ` Before the crowd: ${baseline.answers} answers.` : ""}
          </p>

          {summary.products.length > 0 && (
            <div className="mt-8">
              <p className="eyebrow">Would they pay?</p>
              <ul className="mt-3 space-y-2">
                {summary.products.map((p) => (
                  <li key={p.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3">
                    <span className="truncate text-[14px] font-semibold">{screenText(p.name, 40)}</span>
                    <span className="flex h-2 bg-line">
                      <span className="h-full bg-ink" style={{ width: `${(p.yes / p.answered) * 100}%` }} />
                      <span className="h-full bg-ink/35" style={{ width: `${(p.maybe / p.answered) * 100}%` }} />
                    </span>
                    <span className="text-right font-mono text-[12px] whitespace-nowrap text-muted tabular-nums">
                      {p.yes} yes · {p.maybe} maybe
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {recent.length > 0 && (
            <p className="mt-6 truncate text-[14px] text-muted">
              Latest: {recent.map((r) => screenText(r.first_name || "Someone", 20)).join(" · ")}
            </p>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/product" className="btn btn-primary h-11 px-5 text-[15px]">
              Open step 3 <ArrowRight className="size-4" strokeWidth={2.5} />
            </Link>
            <button type="button" onClick={() => void rerun()} disabled={busy} className="btn btn-secondary h-11 px-4 text-[14px]">
              <RotateCcw className="size-3.5" strokeWidth={2.25} /> Rerun now
            </button>
          </div>
        </div>
      </div>
    </Frame>
  );
}

function PickCard({ label, pick, before }: { label: string; pick: TopPick | null; before: TopPick | null }) {
  const same = before && pick && before.name === pick.name;
  const was = (now: string, then: string | null) => (then && then !== now ? then : null);
  return (
    <div className="shadow-frame px-5 py-5">
      <p className="eyebrow">{label}</p>
      <h3 className="display mt-2 text-[24px] leading-tight">{pick ? screenText(pick.name) : "…"}</h3>
      {before && pick && !same && <p className="mt-1 text-[13px] text-muted">was {screenText(before.name)}</p>}
      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="Chance of a first sale" value={pick ? pct(pick.p_first_sale) : "…"} was={same && pick ? was(pct(pick.p_first_sale), pct(before!.p_first_sale)) : null} />
        <Stat label="Expected first month" value={pick ? money(pick.expected_revenue_30d) : "…"} was={same && pick ? was(money(pick.expected_revenue_30d), money(before!.expected_revenue_30d)) : null} />
        <Stat label="Days to first dollar" value={pick ? days(pick.time_to_first_dollar_days) : "…"} was={same && pick ? was(days(pick.time_to_first_dollar_days), days(before!.time_to_first_dollar_days)) : null} />
      </dl>
    </div>
  );
}

function Stat({ label, value, was }: { label: string; value: string; was: string | null }) {
  return (
    <div>
      <dt className="text-[12px] leading-4 text-muted">{label}</dt>
      <dd className="mt-1 text-[26px] font-bold tabular-nums">{value}</dd>
      {was && <dd className="font-mono text-[12px] text-muted tabular-nums">was {was}</dd>}
    </div>
  );
}

function Frame({ children }: { children?: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[1280px] px-10 pt-8 pb-12">
      <div className="mb-10 flex items-center justify-between">
        <Logo height={34} />
        <span className="eyebrow">Live · First Dollar</span>
      </div>
      {children}
    </main>
  );
}
