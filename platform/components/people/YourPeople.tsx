"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { StepGate } from "@/components/step/StepGate";
import { ResumeCard } from "./ResumeCard";
import { AskYourPeople } from "./AskYourPeople";
import { BrandLogo } from "./BrandLogo";
import { nextStep } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile } from "@/lib/profile/types";
import { primarySocial, socialStats, toAudience } from "@/lib/socials/audience";
import {
  PLATFORM_META,
  SOCIAL_PLATFORMS,
  parseHandle,
  type SocialPlatform,
  type SocialProfile,
} from "@/lib/socials/types";

type Pull =
  | { status: "idle" }
  | { status: "loading"; since: number }
  | { status: "error"; message: string };

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const fmt = (n: number | null | undefined) =>
  n == null ? "—" : compact.format(n);
const pct = (n: number | null | undefined) =>
  n == null ? "—" : n > 0 && n < 0.0001 ? "<0.01%" : `${(n * 100).toFixed(n < 0.01 ? 2 : 1)}%`;

export function YourPeople() {
  const { profile, patchProfile } = useProfile();
  const saveAudience = () => {
    const real = (profile.socials ?? []).filter((s) => s.source !== "demo");
    if (real.length) patchProfile({ audience: toAudience(real, profile.audience) });
  };
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Your people" beforeNext={saveAudience} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <StepGate step="people">
          <Socials />
        </StepGate>
      </div>
    </div>
  );
}

function Socials() {
  const router = useRouter();
  const { profile, patchProfile, completeStep, demo } = useProfile();
  const socials = useMemo(
    () => profile.socials ?? demoSocials(profile, demo),
    [profile, demo],
  );

  const [handles, setHandles] = useState<Record<SocialPlatform, string>>(() => {
    const start = { instagram: "", tiktok: "", x: "", linkedin: "", github: "" };
    for (const s of socials)
      start[s.platform] = s.source === "demo" ? "" : s.handle;
    return start;
  });
  const [pulls, setPulls] = useState<Partial<Record<SocialPlatform, Pull>>>({});
  // Which platforms can sign in on this server (null until we've asked).
  const [ready, setReady] = useState<Partial<Record<SocialPlatform, boolean>> | null>(null);
  const popup = useRef<Window | null>(null);
  // Platforms without sign-in keys: the "paste your profile link" box that's open.
  const [open, setOpen] = useState<SocialPlatform | null>(null);

  const byPlatform = (p: SocialPlatform) =>
    socials.find((s) => s.platform === p);
  // Parallel pulls land in any order, so each write starts from the newest list, not this render's.
  const latest = useRef(socials);
  latest.current = socials;
  const save = (next: SocialProfile[]) => {
    latest.current = next;
    patchProfile({ socials: next });
  };

  async function pull(platform: SocialPlatform, raw = handles[platform]) {
    const handle = parseHandle(platform, raw);
    if (!handle) {
      setPulls((p) => ({
        ...p,
        [platform]: {
          status: "error",
          message: "That doesn't look like a handle or profile link.",
        },
      }));
      return;
    }
    setPulls((p) => ({
      ...p,
      [platform]: { status: "loading", since: Date.now() },
    }));
    try {
      const res = await fetch("/api/socials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, handle }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Something went wrong.");
      const result = body as SocialProfile;
      save([
        ...latest.current.filter(
          (s) => s.platform !== platform && s.source !== "demo",
        ),
        result,
      ]);
      setPulls((p) => ({ ...p, [platform]: { status: "idle" } }));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Something went wrong.";
      setPulls((p) => ({ ...p, [platform]: { status: "error", message } }));
    }
  }

  /** One click: sign in on the platform in a popup; the callback posts the account back here. */
  function connect(platform: SocialPlatform) {
    if (!ready?.[platform]) {
      setOpen((o) => (o === platform ? null : platform));
      return;
    }
    const w = 520;
    const h = 720;
    const win = window.open(
      `/api/connect/${platform}`,
      "firstdollar-connect",
      `width=${w},height=${h},left=${window.screenX + (window.outerWidth - w) / 2},top=${window.screenY + 60}`,
    );
    if (!win) {
      window.location.assign(`/api/connect/${platform}`); // popups blocked: full-page redirect, back to #connect
      return;
    }
    popup.current = win;
    setPulls((p) => ({ ...p, [platform]: { status: "loading", since: Date.now() } }));
    const watch = setInterval(() => {
      if (!win.closed) return;
      clearInterval(watch);
      // Closed without a result: back to "Connect".
      setPulls((p) => (p[platform]?.status === "loading" ? { ...p, [platform]: { status: "idle" } } : p));
    }, 500);
  }

  useEffect(() => {
    fetch("/api/connect", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: Record<SocialPlatform, { ready: boolean }>) =>
        setReady(Object.fromEntries(SOCIAL_PLATFORMS.map((p) => [p, Boolean(b[p]?.ready)]))),
      )
      .catch(() => setReady({}));

    const land = (m: { type?: string; platform?: SocialPlatform; profile?: SocialProfile; error?: string }) => {
      if (m?.type !== "firstdollar:connect" || !m.platform || !SOCIAL_PLATFORMS.includes(m.platform)) return;
      const platform = m.platform;
      if (m.profile) {
        save([...latest.current.filter((x) => x.platform !== platform && x.source !== "demo"), m.profile]);
        setPulls((p) => ({ ...p, [platform]: { status: "idle" } }));
      } else {
        setPulls((p) => ({ ...p, [platform]: { status: "error", message: m.error ?? "Couldn't connect." } }));
      }
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin === window.location.origin) land(e.data);
    };
    window.addEventListener("message", onMessage);
    // No popup (blocked, or mobile): the callback redirected here with the result in the hash.
    const hash = window.location.hash.match(/^#connect=(.+)$/);
    if (hash) {
      try {
        land(JSON.parse(decodeURIComponent(hash[1])));
      } catch {
        /* ignore a mangled hash */
      }
      history.replaceState(null, "", window.location.pathname);
    }
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function remove(platform: SocialPlatform) {
    save(latest.current.filter((s) => s.platform !== platform));
    setHandles((h) => ({ ...h, [platform]: "" }));
    setPulls((p) => ({ ...p, [platform]: { status: "idle" } }));
  }

  function next() {
    const real = socials.filter((s) => s.source !== "demo");
    if (real.length)
      patchProfile({ socials, audience: toAudience(real, profile.audience) });
    completeStep("people");
    router.push(nextStep("people")!.href);
  }

  const loading = SOCIAL_PLATFORMS.some((p) => pulls[p]?.status === "loading");
  const primary = primarySocial(socials);
  const totalFollowers = socials.reduce((sum, s) => sum + s.followers, 0);

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pt-12 pb-20">
      <h1 className="display text-[44px] leading-[0.95] sm:text-[56px]">
        Who already
        <br />
        follows you?
      </h1>
      <p className="mt-5 max-w-[540px] text-[15px] leading-6 text-muted">
        Tap the places you post and add your profile link. We read public
        numbers only, followers and views on recent posts, so the model knows
        how many people your first product can reach.
      </p>

      {socials.length > 0 && (
        <div className="cut mt-10 grid grid-cols-3 bg-ink text-white">
          <HeroStat label="Total followers" value={fmt(totalFollowers)} />
          <HeroStat label="Accounts" value={String(socials.length)} />
          <HeroStat
            label="Model reads"
            value={primary ? PLATFORM_META[primary.platform].label : "—"}
            small={Boolean(
              primary && PLATFORM_META[primary.platform].label.length > 6,
            )}
          />
        </div>
      )}

      <ul className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {SOCIAL_PLATFORMS.map((p) => (
          <PlatformTile
            key={p}
            platform={p}
            pull={pulls[p] ?? { status: "idle" }}
            result={byPlatform(p)}
            active={open === p}
            onClick={() => connect(p)}
          />
        ))}
      </ul>
      {open && !byPlatform(open) && (
        <ConnectBox
          key={open}
          platform={open}
          value={handles[open]}
          onChange={(v) => setHandles((h) => ({ ...h, [open]: v }))}
          onConnect={() => pull(open)}
          pull={pulls[open] ?? { status: "idle" }}
        />
      )}
      {[...new Set(SOCIAL_PLATFORMS.flatMap((p) => { const x = pulls[p]; return x?.status === "error" && p !== open ? [x.message] : []; }))].map((m) => (
        <p key={m} className="mt-3 text-[13px] font-medium text-danger">
          {m}
        </p>
      ))}
      <p className="mt-3 text-[12px] text-faint">We only read public numbers · each account takes 10–60 s · remove any time</p>

      {socials.length > 0 && (
        <div className="mt-6 space-y-3">
          {SOCIAL_PLATFORMS.filter((p) => byPlatform(p)).map((p) => (
            <PlatformRow
              key={p}
              platform={p}
              value={handles[p]}
              onChange={(v) => setHandles((h) => ({ ...h, [p]: v }))}
              onPull={() => pull(p)}
              onRemove={() => remove(p)}
              pull={pulls[p] ?? { status: "idle" }}
              result={byPlatform(p)}
              primary={primary?.platform === p && socials.length > 1}
            />
          ))}
        </div>
      )}

      <Section
        title="Your track record"
        note="Your résumé tells the model what you've actually done, so it can back the product with proof."
      >
        <ResumeCard />
      </Section>

      <Section
        title="People who know you"
        note="Friends, family and followers are your first buyers and your first proof. Send them a 2-minute form; their answers go into the model."
      >
        <AskYourPeople />
      </Section>

      <div className="mt-12 flex flex-wrap items-center gap-4 border-t border-line pt-8">
        <button
          type="button"
          onClick={next}
          disabled={loading}
          className="btn btn-primary h-12 px-6 text-[15px]"
        >
          Continue to your first product
          <ArrowRight className="size-4" strokeWidth={2.5} />
        </button>
        {socials.length === 0 && (
          <span className="text-[13px] text-muted">
            Not posting anywhere yet? That&apos;s fine, continue.
          </span>
        )}
      </div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="display text-[26px] leading-tight">{title}</h2>
      <p className="mt-1.5 mb-5 max-w-[540px] text-[14px] leading-6 text-muted">{note}</p>
      {children}
    </section>
  );
}

function HeroStat({
  label,
  value,
  small,
}: {
  label: string;
  value: string;
  small?: boolean;
}) {
  return (
    <div className="min-w-0 border-r border-white/15 px-3 py-4 last:border-r-0 sm:px-5 sm:py-5">
      <p className="eyebrow text-white/50">{label}</p>
      <p
        className={`display mt-2 tabular-nums ${small ? "text-[18px] leading-8 sm:text-[26px] sm:leading-[40px]" : "text-[28px] leading-8 sm:text-[40px] sm:leading-10"}`}
      >
        {value}
      </p>
    </div>
  );
}

function PlatformRow({
  platform,
  value,
  onChange,
  onPull,
  onRemove,
  pull,
  result,
  primary,
}: {
  platform: SocialPlatform;
  value: string;
  onChange: (v: string) => void;
  onPull: () => void;
  onRemove: () => void;
  pull: Pull;
  result?: SocialProfile;
  primary: boolean;
}) {
  const meta = PLATFORM_META[platform];
  const loading = pull.status === "loading";

  if (result && !loading) {
    return (
      <div className="frame animate-rise">
        <div className="frame-inner px-5 pt-5 pb-4">
          <div className="flex items-start gap-4">
            <LogoBadge platform={platform} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-[16px] font-bold tracking-[-0.01em]">
                  {result.name ?? result.handle}
                </span>
                {result.source === "demo" && <Tag>Demo data</Tag>}
                {primary && <Tag tone="ink">Model reads this</Tag>}
              </div>
              <a
                href={result.url}
                target="_blank"
                rel="noreferrer"
                className="mt-0.5 inline-flex items-center gap-0.5 font-mono text-[12px] text-muted hover:text-ink"
              >
                {platform === "linkedin"
                  ? `in/${result.handle}`
                  : `@${result.handle}`}
                <ArrowUpRight className="size-3" />
              </a>
            </div>
            <div className="-mt-1 -mr-1 flex shrink-0 items-center">
              <IconButton label="Remove" onClick={onRemove}>
                <X className="size-4" strokeWidth={2.25} />
              </IconButton>
            </div>
          </div>
          <Stats profile={result} />
          <TopPosts profile={result} />
        </div>
      </div>
    );
  }

  return (
    <form
      className={`relative overflow-hidden bg-white transition-shadow ${
        loading
          ? "shadow-frame"
          : "shadow-[inset_0_0_0_1px_var(--color-line)] focus-within:shadow-frame"
      }`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!loading) onPull();
      }}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <LogoBadge platform={platform} />
        <label
          className="flex-1 text-[15px] font-bold sm:w-[76px] sm:flex-none"
          htmlFor={`handle-${platform}`}
        >
          {meta.label}
        </label>
        <div className="flex w-full items-center gap-3 sm:w-auto sm:flex-1">
          <input
            id={`handle-${platform}`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={meta.placeholder}
            disabled={loading}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="h-10 min-w-0 flex-1 border-b-[1.5px] border-line bg-transparent font-mono text-[14px] outline-none placeholder:font-sans placeholder:text-faint focus:border-ink focus-visible:outline-none disabled:text-muted"
          />
          <button
            type="submit"
            disabled={loading || !value.trim()}
            className="btn btn-primary btn-sm w-[88px]"
          >
            {loading ? <Elapsed since={pull.since} /> : "Pull"}
          </button>
        </div>
      </div>
      {loading && (
        <div className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-line">
          <div className="h-full w-2/5 animate-scan bg-ink" />
        </div>
      )}
      {pull.status === "error" && (
        <p className="-mt-1 px-5 pb-4 text-[13px] sm:pl-[156px] font-medium text-danger">
          {pull.message}
        </p>
      )}
    </form>
  );
}

function PlatformTile({
  platform,
  pull,
  result,
  active,
  onClick,
}: {
  platform: SocialPlatform;
  pull: Pull;
  result?: SocialProfile;
  active: boolean;
  onClick: () => void;
}) {
  const loading = pull.status === "loading";
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={Boolean(result) || loading}
        aria-expanded={active}
        className={`relative flex w-full flex-col items-center gap-2 overflow-hidden bg-white px-2 pt-5 pb-4 text-center transition-shadow ${
          result || loading || active
            ? "shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
            : "shadow-[inset_0_0_0_1px_var(--color-line)] enabled:hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)]"
        }`}
      >
        <span className="relative">
          <BrandLogo platform={platform} size={30} />
          {result && (
            <span className="absolute -right-2 -bottom-1 grid size-4 place-items-center rounded-full bg-ink text-white">
              <Check className="size-2.5" strokeWidth={3.5} />
            </span>
          )}
        </span>
        <span className="text-[13px] font-semibold">{PLATFORM_META[platform].label}</span>
        {result ? (
          <span className="h-7 font-mono text-[11px] leading-7 text-muted tabular-nums">
            {platform === "linkedin" && !result.followers ? "Connected" : `${fmt(result.followers)} followers`}
          </span>
        ) : loading ? (
          <span className="h-7 font-mono text-[11px] leading-7 text-muted">
            <Elapsed since={pull.since} />
          </span>
        ) : pull.status === "error" ? (
          <span className="h-7 font-mono text-[11px] leading-7 text-danger">Try again</span>
        ) : (
          <span className="inline-flex h-7 items-center bg-ink px-3 text-[12px] font-semibold text-white">Connect</span>
        )}
        {loading && (
          <span className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-line">
            <span className="block h-full w-2/5 animate-scan bg-ink" />
          </span>
        )}
      </button>
    </li>
  );
}

// Where to find your own profile link on each platform (signed-in pages that land on, or link to, your profile).
const FIND_PROFILE: Record<SocialPlatform, string> = {
  instagram: "https://www.instagram.com/accounts/edit/",
  tiktok: "https://www.tiktok.com/profile",
  x: "https://x.com/home",
  linkedin: "https://www.linkedin.com/in/me/",
  github: "https://github.com/settings/profile",
};

function ConnectBox({
  platform,
  value,
  onChange,
  onConnect,
  pull,
}: {
  platform: SocialPlatform;
  value: string;
  onChange: (v: string) => void;
  onConnect: () => void;
  pull: Pull;
}) {
  const meta = PLATFORM_META[platform];
  const loading = pull.status === "loading";
  return (
    <form
      className="relative mt-3 animate-rise overflow-hidden bg-white px-5 py-4 shadow-frame"
      onSubmit={(e) => {
        e.preventDefault();
        if (!loading) onConnect();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={`handle-${platform}`} className="flex items-center gap-2 text-[14px] font-bold">
          <BrandLogo platform={platform} size={18} /> Paste your {meta.label} profile link
        </label>
        <a
          href={FIND_PROFILE[platform]}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-0.5 text-[12px] text-muted hover:text-ink"
        >
          Open {meta.label} to copy it <ArrowUpRight className="size-3" />
        </a>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <input
          id={`handle-${platform}`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={meta.placeholder}
          disabled={loading}
          autoFocus
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 border-b-[1.5px] border-line bg-transparent font-mono text-[14px] outline-none placeholder:font-sans placeholder:text-faint focus:border-ink focus-visible:outline-none disabled:text-muted"
        />
        <button type="submit" disabled={loading || !value.trim()} className="btn btn-primary btn-sm w-[96px]">
          {loading ? <Elapsed since={pull.since} /> : "Connect"}
        </button>
      </div>
      {pull.status === "error" && <p className="mt-3 text-[13px] font-medium text-danger">{pull.message}</p>}
      {loading && (
        <div className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden bg-line">
          <div className="h-full w-2/5 animate-scan bg-ink" />
        </div>
      )}
    </form>
  );
}

function Stats({ profile }: { profile: SocialProfile }) {
  const s = socialStats(profile);
  const items = [
    { label: "Followers", value: fmt(s.followers) },
    {
      label: "Typical views",
      value: s.posts_with_views ? fmt(s.median_views) : "n/a",
    },
    { label: "Engagement", value: pct(s.engagement_rate) },
    {
      label: "Posts · 90d",
      value: profile.posts.length ? String(s.posts_last_90_days) : "—",
    },
  ];
  return (
    <dl className="mt-5 grid grid-cols-2 border-t border-line sm:grid-cols-4">
      {items.map((i, n) => (
        <div
          key={i.label}
          className={`pt-4 pb-1 ${n > 0 ? "sm:border-l sm:border-line sm:pl-4" : ""}`}
        >
          <dt className="eyebrow">{i.label}</dt>
          <dd className="display mt-1 text-[26px] leading-8 tabular-nums">
            {i.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function TopPosts({ profile }: { profile: SocialProfile }) {
  const [open, setOpen] = useState(false);
  if (!profile.posts.length) return null;
  const score = (p: SocialProfile["posts"][number]) =>
    p.views ?? (p.likes ?? 0) + (p.comments ?? 0) * 3;
  const top = [...profile.posts]
    .filter((p) => !p.sponsored)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 5);
  const max = Math.max(1, ...top.map(score));

  return (
    <div className="mt-4 border-t border-line pt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="eyebrow inline-flex items-center gap-1.5 hover:text-ink"
      >
        <ChevronDown
          className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
          strokeWidth={2.5}
        />
        {open ? "Hide" : "Top"} posts · {profile.posts.length} read
      </button>
      {open && (
        <ul className="mt-3 space-y-2">
          {top.map((p, i) => (
            <li
              key={i}
              className="grid grid-cols-[64px_1fr] items-center gap-3"
            >
              <span className="text-right font-mono text-[12px] font-medium tabular-nums">
                {p.views != null ? fmt(p.views) : `${fmt(p.likes)} ♥`}
              </span>
              <div className="relative min-w-0 py-1">
                <div
                  className="absolute inset-y-0 left-0 bg-hover"
                  style={{ width: `${(score(p) / max) * 100}%` }}
                />
                <div className="absolute inset-y-0 left-0 w-[3px] bg-ink" />
                {p.url ? (
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noreferrer"
                    className="relative block truncate pl-3 text-[13px] text-ink-soft hover:text-ink"
                  >
                    {p.label}
                  </a>
                ) : (
                  <span className="relative block truncate pl-3 text-[13px] text-ink-soft">
                    {p.label}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="font-mono tabular-nums">
      {Math.max(0, Math.round((now - since) / 1000))}s
    </span>
  );
}

function LogoBadge({ platform }: { platform: SocialPlatform }) {
  return (
    <span aria-hidden className="cut-xs grid size-10 shrink-0 place-items-center bg-hover">
      <BrandLogo platform={platform} size={20} />
    </span>
  );
}

function Tag({ children, tone }: { children: ReactNode; tone?: "ink" }) {
  return (
    <span
      className={`inline-flex h-5 items-center px-1.5 font-mono text-[10px] font-medium tracking-[0.08em] uppercase ${
        tone === "ink"
          ? "bg-ink text-white"
          : "shadow-[inset_0_0_0_1px_var(--color-line-strong)] text-ink"
      }`}
    >
      {children}
    </span>
  );
}

function IconButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-8 place-items-center text-muted transition-colors hover:bg-ink hover:text-white"
    >
      {children}
    </button>
  );
}

/** For the pitch: show Marcus's Instagram from the fixture instead of scraping. */
function demoSocials(profile: ModelProfile, demo: boolean): SocialProfile[] {
  const a = profile.audience;
  if (!demo || !a?.platform) return [];
  const posts = Array.isArray(a.posts)
    ? (a.posts as Record<string, unknown>[])
    : [];
  return [
    {
      platform: a.platform as SocialPlatform,
      handle: "marcus.reid",
      url: "#",
      name: profile.creator?.name ?? null,
      bio: null,
      followers: a.followers,
      following: null,
      post_count: null,
      verified: false,
      posts: posts.map((p) => ({
        date: (p.date as string) ?? null,
        label: (p.label as string) ?? "",
        url: null,
        views: (p.views as number) ?? null,
        likes: (p.likes as number) ?? null,
        comments: (p.comments as number) ?? null,
        shares: (p.shares as number) ?? null,
        reposts: (p.reposts as number) ?? null,
        sponsored: Boolean(p.sponsored),
        pinned: false,
      })),
      fetched_at: new Date().toISOString(),
      source: "demo",
    },
  ];
}
