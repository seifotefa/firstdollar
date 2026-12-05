"use client";

/**
 * Step 1: chat with FirstDollar (ElevenLabs agent from ai/voice) in the platform's design.
 * Chat-first like ChatGPT: type in the composer, or tap the waveform for voice mode (the dark
 * dollar-coin overlay). Both are the same conversation; the transcript always lands here as chat.
 */
import { ConversationProvider } from "@elevenlabs/react";
import { ArrowRight, Check, Copy, FileText, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { STEP_TITLES, type VoiceOnboardingState } from "@firstdollar/ai/voice/state";
import { type VoiceOnboardingOptions, useVoiceOnboarding } from "@firstdollar/ai/voice/useVoiceOnboarding";
import { Composer } from "@/components/chat/Composer";
import { Message, Typing } from "@/components/chat/Message";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoiceMode } from "@/components/voice/VoiceMode";
import { VoiceOrb } from "@/components/voice/VoiceOrb";
import { money, pct } from "@/lib/model/format";
import type { ChatMessage } from "@/lib/profile/store";

/** onType opens the platform's step-by-step form interview (AboutYou). */
type Props = VoiceOnboardingOptions & { onType: () => void };
type Voice = ReturnType<typeof useVoiceOnboarding>;

const MIC_OK = "firstdollar:mic-explained";

export function VoiceChat(props: Props) {
  return (
    <ConversationProvider>
      <Conversation {...props} />
    </ConversationProvider>
  );
}

function Conversation({ onType, ...opts }: Props) {
  const router = useRouter();
  const v = useVoiceOnboarding(opts);
  const s = v.state;
  // Skipping ahead is open once FirstDollar has saved anything; the rest can be filled in later.
  const canSkip = Object.keys(s.answers).length > 0 || Object.keys(s.fields).length > 0;

  const skipToPeople = () => {
    if (v.status !== "disconnected") v.stop();
    opts.onStep?.("people"); // marks About you as done
    router.push("/people");
  };
  const [draft, setDraft] = useState("");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [askMic, setAskMic] = useState(false);
  const voiceButton = useRef<HTMLButtonElement | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const messages: ChatMessage[] = s.transcript.map((t) => ({
    id: `t${t.i}`,
    role: t.role === "agent" ? "assistant" : "user",
    content: t.text,
  }));
  const textLive = v.status === "connected" && s.mode === "text";
  const waiting = (v.status === "connected" || v.status === "connecting") && (s.transcript.at(-1)?.role === "user" || !s.transcript.length);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [s.transcript.length, s.card, v.uploadKind]);

  // Mic denied: the hook falls back to text, so leave voice mode.
  useEffect(() => {
    if (voiceOpen && v.notice) setVoiceOpen(false);
  }, [voiceOpen, v.notice]);

  const openVoice = () => {
    setAskMic(false);
    setVoiceOpen(true);
    if (v.status === "connected" && s.mode === "voice") return;
    if (v.status === "connected" || v.status === "connecting") void v.switchMode("voice");
    else void v.start("voice");
  };

  const onVoice = (button: HTMLButtonElement) => {
    voiceButton.current = button;
    let explained = false;
    try {
      explained = localStorage.getItem(MIC_OK) === "1";
    } catch {
      explained = false;
    }
    if (explained) openVoice();
    else setAskMic(true);
  };

  const allowMic = () => {
    try {
      localStorage.setItem(MIC_OK, "1");
    } catch {
      /* fine: we'll explain again next time */
    }
    openVoice();
  };

  const send = (text: string) => {
    v.sendText(text);
    setDraft("");
  };

  return (
    <div className="relative flex h-full flex-col">
      <PageHeader
        title="About you"
        actions={
          <>
            <button type="button" onClick={onType} className="btn btn-secondary btn-sm">
              <FileText className="size-3.5" strokeWidth={2} /> Use the form
            </button>
            {canSkip && (
              <button type="button" onClick={skipToPeople} className="btn btn-primary btn-sm">
                Continue to step 2 <ArrowRight className="size-3.5" strokeWidth={2} />
              </button>
            )}
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[680px] space-y-6 px-6 pt-8 pb-52">
          {s.transcript.length > 0 ? <ProgressLine v={v} /> : <Intro />}

          {messages.map((m) => (
            <Message key={m.id} message={m} />
          ))}
          {waiting && !voiceOpen && <Typing />}

          {v.uploadKind && !voiceOpen && <UploadBox kind={v.uploadKind} onFiles={v.submitUpload} />}
          {s.card && s.card.type !== "upload" && s.card.type !== "progress" && <Card s={s} />}
          <div ref={bottom} />
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-white from-60% to-transparent pt-10">
        <div className="pointer-events-auto mx-auto w-full max-w-[680px] px-6 pb-5">
          {askMic && (
            <div className="mb-3 flex animate-rise flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 shadow-frame">
              <p className="text-[13px] leading-5 text-ink">
                FirstDollar needs your microphone to hear you. Your voice is processed by ElevenLabs.
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={allowMic} className="btn btn-primary btn-sm">
                  Continue
                </button>
                <button type="button" onClick={() => setAskMic(false)} className="btn btn-secondary btn-sm">
                  Not now
                </button>
              </div>
            </div>
          )}
          {textLive && !voiceOpen && (
            <div className="mb-2 flex items-center gap-2">
              <VoiceOrb state="listening" size={18} decorative />
              <span className="eyebrow">FirstDollar · text</span>
            </div>
          )}
          {(v.notice || v.error) && !voiceOpen && (
            <p className={`mb-2 text-[12px] ${v.error ? "text-danger" : "text-muted"}`}>{v.error ?? v.notice}</p>
          )}
          <Composer
            value={draft}
            onChange={setDraft}
            onSend={send}
            placeholder={s.transcript.length ? "Type your answer" : "Say hi to FirstDollar, or tap the waveform to talk"}
            attachment={null}
            onAttach={() => {}}
            showAttach={false}
            onVoice={onVoice}
          />
          {v.resumeLine && v.status === "disconnected" && (
            <p className="mt-2.5 text-center text-[12px] text-faint">{v.resumeLine}</p>
          )}
        </div>
      </div>

      {voiceOpen && (
        <VoiceMode
          v={v}
          origin={voiceButton.current}
          onClose={() => {
            v.stop();
            setVoiceOpen(false);
          }}
          onType={() => {
            setVoiceOpen(false);
            void v.switchMode("text");
          }}
        />
      )}
    </div>
  );
}

function Intro() {
  return (
    <div className="animate-rise pt-6 pb-2">
      <p className="eyebrow">Step 1 of 5 · About you</p>
      <h1 className="display mt-3 text-[44px] leading-[0.95] sm:text-[56px]">Talk it through</h1>
      <p className="mt-5 max-w-[520px] text-[16px] leading-7 text-ink-soft">
        Five minutes with FirstDollar. It asks one short question at a time, reacts to what you say, and turns your
        answers into the plan for your first product. Tap the waveform to talk, or just type.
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
