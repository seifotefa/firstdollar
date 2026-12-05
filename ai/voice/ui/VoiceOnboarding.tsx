"use client";
// Minimal, unstyled test UI for the FirstDollar voice agent. platform-agent owns the real design.
import { ConversationProvider } from "@elevenlabs/react";
import { type FormEvent, useState } from "react";
import { STEP_TITLES, type VoiceOnboardingState } from "../state";
import { type VoiceOnboardingOptions, useVoiceOnboarding } from "../useVoiceOnboarding";

export function VoiceOnboarding(props: VoiceOnboardingOptions) {
  return (
    <ConversationProvider>
      <VoiceOnboardingInner {...props} />
    </ConversationProvider>
  );
}

function CardView({ s }: { s: VoiceOnboardingState }) {
  const c = s.card;
  if (!c) return null;
  const f = (p: string) => (s.fields[p] ? String(Array.isArray(s.fields[p].value) ? (s.fields[p].value as unknown[]).join(", ") : s.fields[p].value) : "—");
  switch (c.type) {
    case "profile":
      return (
        <section aria-label="Your profile">
          <h3>{s.creatorName ?? "You"}</h3>
          <p>Proof: {s.answers.credibility?.summary ?? "—"}</p>
          <p>Skills: {s.answers.skills?.summary ?? "—"}</p>
          <p>Audience: {s.audience.followers != null ? `${s.audience.followers} followers` : f("audience.followers")}</p>
          <p>Hours a week: {f("constraints.hours_per_week")}</p>
        </section>
      );
    case "strength":
      return (
        <section aria-label="Your strength">
          <h3>Your strongest factor: {c.factor}</h3>
          <blockquote>"{c.quote}"</blockquote>
        </section>
      );
    case "reach":
      return <section aria-label="Your reach"><h3>About {c.viewsPerPost.toLocaleString()} people see each post</h3></section>;
    case "pick": {
      const p = s.picks?.find((x) => x.rank === c.rank);
      if (!p) return null;
      return (
        <section aria-label={`Pick ${p.rank}`}>
          <h3>#{p.rank} {p.name}</h3>
          <p>About {Math.round(p.timeToFirstDollarDays)} days to a first dollar · {Math.round(p.pFirstSale * 100)}% chance of a sale in 30 days · ${p.price}</p>
          {p.note ? <p>Note: {p.note}</p> : null}
          <ul>{p.why.map((w) => <li key={w}>{w}</li>)}</ul>
        </section>
      );
    }
    case "questionnaire":
      return <section aria-label="Questionnaire"><h3>Share with your people</h3><a href={c.link}>{c.link}</a></section>;
    case "upload":
      return <section aria-label="Upload"><h3>Upload: {c.kind.replace(/_/g, " ")}</h3></section>;
    case "outline":
      return (
        <section aria-label="Outline">
          <h3>{s.chosen?.name ?? "Your product"}</h3>
          <p>For: {f("build.audience")}</p>
          <p>Key ideas: {f("build.key_ideas")}</p>
          <p>Best story: {f("build.best_story")}</p>
        </section>
      );
    case "launch":
      return (
        <section aria-label="Launch">
          <h3>Launch week</h3>
          <p>Starts: {f("launch.start_day")}</p>
          <p>Platforms: {f("launch.platforms")}</p>
          <p>Message first: {f("launch.warm_contacts")}</p>
        </section>
      );
    case "progress":
      return null;
  }
}

function VoiceOnboardingInner(props: VoiceOnboardingOptions) {
  const v = useVoiceOnboarding(props);
  const [text, setText] = useState("");
  const [explained, setExplained] = useState(false);
  const s = v.state;
  const connected = v.status === "connected";

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    v.sendText(text);
    setText("");
  };

  return (
    <div>
      <p>
        {STEP_TITLES[s.step]} · {v.progress.line}
      </p>
      <p>
        Status: {v.status}
        {connected ? (s.mode === "voice" ? (v.isSpeaking ? " · FirstDollar is speaking" : " · listening") : " · text mode") : ""}
      </p>
      {v.error ? <p role="alert">Error: {v.error}</p> : null}
      {v.notice ? <p>{v.notice}</p> : null}
      {!connected && v.resumeLine ? <p>{v.resumeLine}</p> : null}

      {!connected ? (
        explained ? (
          <div>
            <button type="button" onClick={() => v.start("voice")} disabled={!v.ready}>
              Allow mic and start talking
            </button>
            <button type="button" onClick={() => v.start("text")} disabled={!v.ready}>
              Type instead
            </button>
          </div>
        ) : (
          <div>
            <p>
              FirstDollar talks with you to learn what you know and who you reach. Your browser will ask for the
              microphone so it can hear you. Your voice is processed by ElevenLabs and your words are saved to build
              your profile. You can type instead at any time.
            </p>
            <button type="button" onClick={() => setExplained(true)} disabled={!v.ready}>
              Continue
            </button>
            <button type="button" onClick={() => v.start("text")} disabled={!v.ready}>
              Type instead
            </button>
          </div>
        )
      ) : (
        <div>
          <button type="button" onClick={v.stop}>End</button>
          <button type="button" onClick={() => void v.switchMode()}>
            {s.mode === "voice" ? "Type instead" : "Talk instead"}
          </button>
        </div>
      )}

      {v.uploadKind ? (
        <div>
          <label>
            {v.uploadKind === "insights_screenshots" ? "Insights screenshots" : v.uploadKind === "resume" ? "Résumé (PDF)" : "LinkedIn PDF"}:{" "}
            <input
              type="file"
              multiple={v.uploadKind === "insights_screenshots"}
              accept={v.uploadKind === "insights_screenshots" ? "image/*" : "application/pdf,.pdf,.txt"}
              onChange={(e) => void v.submitUpload(e.target.files)}
            />
          </label>
          <button type="button" onClick={() => void v.submitUpload(null)}>Skip</button>
        </div>
      ) : null}

      <CardView s={s} />

      {connected ? (
        <form onSubmit={onSubmit}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" />
          <button type="submit">Send</button>
        </form>
      ) : null}

      <ol aria-label="Transcript">
        {s.transcript.map((t) => (
          <li key={t.i}>
            <strong>{t.role === "agent" ? "FirstDollar" : "You"}:</strong> {t.text}
          </li>
        ))}
      </ol>
      <button type="button" onClick={v.reset}>Start over</button>
    </div>
  );
}
