"use client";

/**
 * Step 1 voice conversation with FirstDollar (ElevenLabs agent from ai/voice), in the platform's
 * design: chat bubbles like the text interview, a mic orb that reacts to sound, live cards that fill
 * in as the creator talks, and a bottom dock to type, switch modes or end.
 */
import { ConversationProvider } from "@elevenlabs/react";
import { ArrowUp, Check, Copy, Keyboard, Mic, PhoneOff, Upload } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { STEP_TITLES, type VoiceOnboardingState } from "@firstdollar/ai/voice/state";
import { type VoiceOnboardingOptions, useVoiceOnboarding } from "@firstdollar/ai/voice/useVoiceOnboarding";
import { Message, Typing } from "@/components/chat/Message";
import { PageHeader } from "@/components/shell/PageHeader";
import { money, pct } from "@/lib/model/format";
import type { ChatMessage } from "@/lib/profile/store";

type Props = VoiceOnboardingOptions & { onType: () => void };
type Voice = ReturnType<typeof useVoiceOnboarding>;

export function VoiceChat(props: Props) {
  return (
    <ConversationProvider>
      <Conversation {...props} />
    </ConversationProvider>
  );
}

function Conversation({ onType, ...opts }: Props) {
  const v = useVoiceOnboarding(opts);
  const s = v.state;
  const live = v.status === "connected" || v.status === "connecting";
  const started = s.transcript.length > 0 || live;
  const bottom = useRef<HTMLDivElement>(null);

  const messages: ChatMessage[] = s.transcript.map((t) => ({
    id: `t${t.i}`,
    role: t.role === "agent" ? "assistant" : "user",
    content: t.text,
  }));
  const waiting = v.status === "connected" && s.transcript.at(-1)?.role === "user";

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [s.transcript.length, s.card, v.uploadKind]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="About you"
        actions={
          <button type="button" onClick={onType} className="btn btn-secondary btn-sm">
            <Keyboard className="size-3.5" strokeWidth={2} /> Type instead
          </button>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[680px] space-y-6 px-6 pt-8 pb-56">
          {started && <ProgressLine v={v} />}
          {!started && <Intro v={v} />}

          {messages.map((m) => (
            <Message key={m.id} message={m} />
          ))}
          {waiting && <Typing />}

          {v.uploadKind && <UploadBox kind={v.uploadKind} onFiles={v.submitUpload} />}
          {s.card && s.card.type !== "upload" && s.card.type !== "progress" && <Card s={s} />}

          {v.notice && <p className="text-[13px] text-muted">{v.notice}</p>}
          {v.error && (
            <p role="alert" className="text-[13px] text-danger">
              {v.error}
            </p>
          )}
          <div ref={bottom} />
        </div>
      </div>

      {started && <Dock v={v} />}
    </div>
  );
}

// ---------- intro ----------

function Intro({ v }: { v: Voice }) {
  return (
    <div className="animate-rise pt-6">
      <p className="eyebrow">Step 1 of 5 · About you</p>
      <h1 className="display mt-3 text-[44px] leading-[0.95] sm:text-[56px]">Talk it through</h1>
      <p className="mt-5 max-w-[520px] text-[16px] leading-7 text-ink-soft">
        Five minutes with FirstDollar. It asks one short question at a time, reacts to what you say, and turns your
        answers into the plan for your first product.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => v.start("voice")} disabled={!v.ready} className="btn btn-primary h-14 px-7 text-[16px]">
          <Mic className="size-4" strokeWidth={2.5} /> Start talking
        </button>
        <button type="button" onClick={() => v.start("text")} disabled={!v.ready} className="btn btn-secondary h-14 px-6 text-[15px]">
          Chat by text
        </button>
      </div>
      <p className="mt-5 max-w-[520px] text-[12px] leading-5 text-faint">
        Your browser will ask for the microphone so FirstDollar can hear you. Your voice is processed by ElevenLabs and
        your words are saved to build your profile. You can switch to typing at any time.
      </p>
    </div>
  );
}

function ProgressLine({ v }: { v: Voice }) {
  const p = v.progress;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="eyebrow">
          Step {p.stepNumber} of 5 · {STEP_TITLES[p.step]}
        </p>
        <p className="font-mono text-[12px] text-muted tabular-nums">{p.percent}%</p>
      </div>
      <div className="mt-2 h-1 bg-line">
        <div className="h-1 bg-ink transition-[width] duration-500" style={{ width: `${p.percent}%` }} />
      </div>
    </div>
  );
}

// ---------- dock ----------

function Orb({ v }: { v: Voice }) {
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    let raf = 0;
    const tick = () => {
      const { input, output } = v.levels();
      const level = Math.min(1, Math.max(input, output) * 2.2);
      if (ring.current) ring.current.style.transform = `scale(${1 + level * 0.55})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return (
    <div className="relative grid size-14 shrink-0 place-items-center">
      <div ref={ring} className="absolute inset-0 rounded-full bg-ink/10 transition-transform duration-75" />
      <div className={`relative grid size-11 place-items-center rounded-full ${v.isSpeaking ? "bg-ink text-white" : "bg-white text-ink shadow-[inset_0_0_0_2px_var(--color-ink)]"}`}>
        <Mic className="size-4.5" strokeWidth={2.25} />
      </div>
    </div>
  );
}

function Dock({ v }: { v: Voice }) {
  const [draft, setDraft] = useState("");
  const s = v.state;
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    v.sendText(draft);
    setDraft("");
  };

  let body;
  if (v.status === "connecting") {
    body = (
      <div>
        <div className="relative h-1 overflow-hidden bg-line">
          <div className="absolute inset-y-0 w-2/5 animate-scan bg-ink" />
        </div>
        <p className="mt-3 text-center text-[14px] font-medium">Connecting to FirstDollar…</p>
      </div>
    );
  } else if (v.status !== "connected") {
    body = (
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 shadow-frame">
        <p className="text-[14px] text-ink">{v.resumeLine ?? "Paused. Pick up where you left off."}</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => v.start("voice")} className="btn btn-primary btn-sm">
            <Mic className="size-3.5" strokeWidth={2.25} /> Talk
          </button>
          <button type="button" onClick={() => v.start("text")} className="btn btn-secondary btn-sm">
            Text
          </button>
        </div>
      </div>
    );
  } else {
    const voice = s.mode === "voice";
    body = (
      <div className="bg-white px-3 py-3 shadow-frame">
        <div className="flex items-center gap-3">
          {voice && <Orb v={v} />}
          <form onSubmit={send} className="flex min-w-0 flex-1 items-center gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={voice ? (v.isSpeaking ? "FirstDollar is talking…" : "Listening. Or type here") : "Type your answer"}
              aria-label="Message FirstDollar"
              className="h-11 min-w-0 flex-1 bg-transparent px-1 text-[15px] outline-none placeholder:text-faint"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={!draft.trim()}
              className="grid size-9 shrink-0 place-items-center bg-ink text-white disabled:bg-line disabled:text-faint"
            >
              <ArrowUp className="size-4" strokeWidth={2.5} />
            </button>
          </form>
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
          <button type="button" onClick={() => void v.switchMode()} className="eyebrow inline-flex items-center gap-1.5 hover:text-ink">
            {voice ? <Keyboard className="size-3" strokeWidth={2.5} /> : <Mic className="size-3" strokeWidth={2.5} />}
            {voice ? "Switch to text" : "Switch to voice"}
          </button>
          <button type="button" onClick={v.stop} className="eyebrow inline-flex items-center gap-1.5 hover:text-danger">
            <PhoneOff className="size-3" strokeWidth={2.5} /> End
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-white from-60% to-transparent pt-10">
      <div className="pointer-events-auto mx-auto w-full max-w-[680px] px-6 pb-5">{body}</div>
    </div>
  );
}

// ---------- live cards ----------

function UploadBox({ kind, onFiles }: { kind: string; onFiles: (f: FileList | null) => void }) {
  const screenshots = kind === "insights_screenshots";
  return (
    <div className="animate-rise bg-white px-5 py-5 shadow-frame">
      <p className="eyebrow">{screenshots ? "Instagram Insights screenshots" : kind === "resume" ? "Your résumé" : "Your LinkedIn PDF"}</p>
      <label className="mt-3 flex cursor-pointer flex-col items-center gap-2 border border-dashed border-line-strong px-4 py-7 text-center hover:bg-hover">
        <Upload className="size-5" strokeWidth={2} />
        <span className="text-[14px] font-semibold">{screenshots ? "Choose screenshots" : "Choose a PDF"}</span>
        <span className="text-[12px] text-muted">{screenshots ? "Countries, ages, gender. Up to 6 images." : "Up to 5 MB. FirstDollar skips what it already covers."}</span>
        <input
          type="file"
          className="sr-only"
          multiple={screenshots}
          accept={screenshots ? "image/*" : "application/pdf,.pdf,.txt"}
          onChange={(e) => onFiles(e.target.files)}
        />
      </label>
      <button type="button" onClick={() => onFiles(null)} className="eyebrow mt-3 hover:text-ink">
        Skip
      </button>
    </div>
  );
}

function Rows({ title, rows }: { title: string; rows: [string, string | undefined][] }) {
  const shown = rows.filter(([, v]) => v);
  if (!shown.length) return null;
  return (
    <div className="animate-rise">
      <p className="eyebrow mb-3">{title}</p>
      <dl className="divide-y divide-line bg-white shadow-frame">
        {shown.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[130px_1fr] gap-4 px-4 py-3">
            <dt className="pt-px text-[13px] leading-6 text-muted">{label}</dt>
            <dd className="line-clamp-2 text-[14px] leading-6 text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="animate-rise bg-white px-5 py-5 shadow-frame">
      <p className="eyebrow">Share with your people</p>
      <p className="mt-2 text-[14px] text-muted">A two-minute form. Their answers go straight into your plan.</p>
      <div className="mt-4 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate bg-hover px-3 py-2.5 font-mono text-[13px]">{link}</code>
        <button
          type="button"
          onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}
          className="btn btn-secondary btn-sm h-10"
        >
          {copied ? <Check className="size-3.5" strokeWidth={2.5} /> : <Copy className="size-3.5" strokeWidth={2.25} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function Card({ s }: { s: VoiceOnboardingState }) {
  const c = s.card!;
  const a = (k: keyof VoiceOnboardingState["answers"]) => s.answers[k]?.summary;
  const f = (p: string) => {
    const v = s.fields[p]?.value;
    if (v == null) return undefined;
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "boolean") return v ? "Yes" : "No";
    return String(v);
  };

  switch (c.type) {
    case "profile":
      return (
        <Rows
          title="What FirstDollar knows so far"
          rows={[
            ["Name", s.creatorName ?? undefined],
            ["Story", a("life_story")],
            ["Work", a("work")],
            ["Good at", a("skills")],
            ["Proof", a("credibility")],
            ["People ask for", a("what_people_ask_me")],
            ["Hours a week", f("constraints.hours_per_week")],
            ["1:1 calls", f("constraints.calls")],
            ["Followers", s.audience.followers != null ? s.audience.followers.toLocaleString() : f("audience.followers")],
            ["Can message", f("warm_network.reachable_contacts")],
          ]}
        />
      );
    case "strength":
      return (
        <div className="cut animate-rise bg-ink px-6 pt-5 pb-6 text-white">
          <p className="eyebrow text-white/50">Your strongest factor</p>
          <p className="display mt-2 text-[30px] leading-none capitalize">{c.factor}</p>
          <p className="mt-4 text-[15px] leading-7 text-white/80">“{c.quote}”</p>
        </div>
      );
    case "reach":
      return (
        <div className="animate-rise bg-white px-5 py-5 shadow-frame">
          <p className="eyebrow">Your reach</p>
          <p className="display mt-2 text-[40px] leading-none tabular-nums">{c.viewsPerPost.toLocaleString()}</p>
          <p className="mt-2 text-[14px] text-muted">people see a typical post</p>
        </div>
      );
    case "pick": {
      const p = s.picks?.find((x) => x.rank === c.rank);
      if (!p) return null;
      return (
        <div className="animate-rise bg-white px-5 py-5 shadow-frame">
          <p className="eyebrow">Pick {p.rank} of 3</p>
          <p className="display mt-2 text-[26px] leading-tight">{p.name}</p>
          <p className="mt-2 text-[15px] font-semibold">
            First dollar in about {Math.max(1, Math.round(p.timeToFirstDollarDays))} days · {pct(p.pFirstSale)} chance of a sale · {money(p.price)}
          </p>
          {p.note && <p className="mt-1 text-[13px] text-muted">Note: {p.note}</p>}
          <p className="mt-3 text-[14px] leading-6 text-muted">{p.why[0]}</p>
        </div>
      );
    }
    case "questionnaire":
      return <CopyLink link={c.link} />;
    case "outline":
      return (
        <Rows
          title={s.chosen?.name ?? "Your product"}
          rows={[
            ["For", f("build.audience")],
            ["Key ideas", f("build.key_ideas")],
            ["Best story", f("build.best_story")],
          ]}
        />
      );
    case "launch":
      return (
        <Rows
          title="Launch week"
          rows={[
            ["Starts", f("launch.start_day")],
            ["Platforms", f("launch.platforms")],
            ["Message first", f("launch.warm_contacts")],
          ]}
        />
      );
    default:
      return null;
  }
}
