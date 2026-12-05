"use client";

/**
 * Step 1: the FirstDollar voice agent (ai/voice) is the primary path; the text interview
 * (AboutYou) is the "type instead" fallback and the scripted demo (/about?demo).
 * Everything the agent learns is mirrored into the one profile store, and its tools call
 * the platform's own routes (socials, forms, résumé, recommend). One profile, not two.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceOnboarding } from "@firstdollar/ai/voice/ui/VoiceOnboarding";
import { interviewOf, spokenPicks, type PickSummary, type VoiceOnboardingState, type VoiceStep } from "@firstdollar/ai/voice/state";
import type { UploadFile, VoiceActions } from "@firstdollar/ai/voice/tools";
import { PageHeader } from "@/components/shell/PageHeader";
import { generateQuestions } from "@/lib/ask/questions";
import { STEPS, type StepId } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import type { ModelProfile, TopPick } from "@/lib/profile/types";
import type { SocialProfile } from "@/lib/socials/types";
import { AboutYou } from "./AboutYou";

const toBlob = (f: UploadFile) => {
  const bin = atob(f.bytesBase64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: f.mime });
};

const toPick = (t: TopPick): PickSummary => ({
  rank: t.rank,
  name: t.name,
  type: t.type,
  price: t.price,
  targetSegment: t.target_segment,
  timeToFirstDollarDays: t.time_to_first_dollar_days,
  pFirstSale: t.p_first_sale,
  expectedRevenue30d: t.expected_revenue_30d,
  creatorHours: t.creator_hours,
  why: t.why,
  ...(t.note ? { note: t.note } : {}),
});

export function About() {
  const [typed, setTyped] = useState(false);
  const [demo, setDemo] = useState(false);
  useEffect(() => setDemo(new URLSearchParams(window.location.search).has("demo")), []);

  if (typed || demo) {
    return (
      <div className="relative h-full">
        {!demo && (
          <button type="button" onClick={() => setTyped(false)} className="btn btn-secondary btn-sm absolute top-3 right-4 z-10">
            Talk instead
          </button>
        )}
        <AboutYou />
      </div>
    );
  }
  return <Voice onType={() => setTyped(true)} />;
}

function Voice({ onType }: { onType: () => void }) {
  const router = useRouter();
  const { profile, patchProfile, completeStep } = useProfile();
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const last = useRef("");

  /** Mirror the agent's state into the store: verbatim interview answers + the fields it set. */
  const onState = useCallback(
    (s: VoiceOnboardingState) => {
      const p = profileRef.current;
      const f = (k: string) => s.fields[k]?.value;
      const patch: Partial<ModelProfile> = {};
      const interview = interviewOf(s);
      if (Object.keys(interview).length) patch.interview = { ...p.interview, ...interview } as ModelProfile["interview"];
      const name = (f("creator.name") as string | undefined) ?? s.creatorName ?? undefined;
      if (name) patch.creator = { ...p.creator, name };
      const hours = f("constraints.hours_per_week") as number | undefined;
      const calls = f("constraints.calls") as boolean | undefined;
      if (hours != null || calls != null) {
        patch.constraints = {
          ...p.constraints,
          hours_per_week: hours ?? p.constraints?.hours_per_week ?? (undefined as unknown as number),
          calls: calls ?? p.constraints?.calls ?? (undefined as unknown as boolean),
        };
      }
      const reach = f("warm_network.reachable_contacts") as number | undefined;
      const share = f("warm_network.known_personally_share") as number | undefined;
      if (reach != null && share != null) patch.warm_network = { reachable_contacts: reach, known_personally_share: share, source: "voice interview" };
      if (reach != null && p.ask) patch.ask = { ...p.ask, reachable_contacts: reach };
      if (s.audience.followers != null && !(p.socials ?? []).length) patch.audience = { ...p.audience, ...s.audience } as ModelProfile["audience"];
      const key = JSON.stringify(patch);
      if (key !== last.current && key !== "{}") {
        last.current = key;
        patchProfile({ ...patch, model_run: null });
      }
    },
    [patchProfile],
  );

  const onStep = useCallback(
    (step: VoiceStep) => {
      const idx = STEPS.findIndex((s) => s.id === step);
      for (const s of STEPS.slice(0, idx)) completeStep(s.id as StepId);
    },
    [completeStep],
  );

  const actions: VoiceActions = {
    connectInstagram: async (handle) => {
      const res = await fetch("/api/socials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform: "instagram", handle }),
      });
      const body = await res.json().catch(() => ({ error: "bad response" }));
      if (!res.ok || body.error) return { error: body.error ?? `HTTP ${res.status}` };
      const social = body as SocialProfile;
      const socials = [...(profileRef.current.socials ?? []).filter((x) => x.platform !== "instagram"), social];
      patchProfile({ socials, model_run: null });
      const { toAudience } = await import("@/lib/socials/audience");
      const audience = toAudience(socials.filter((x) => x.source !== "demo"), profileRef.current.audience) ?? {};
      return { audience: audience as VoiceOnboardingState["audience"], sources: { "audience.followers": `instagram @${handle}, ${new Date().toISOString().slice(0, 10)}` } };
    },
    createQuestionnaire: async () => {
      const p = profileRef.current;
      if (p.ask?.share_path) return { link: `${window.location.origin}${p.ask.share_path}` };
      const res = await fetch("/api/forms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creator_name: p.creator?.name ?? "", questions: generateQuestions(p) }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.share_path) return { error: body?.error ?? `HTTP ${res.status}` };
      patchProfile({ ask: { form_id: body.id, secret: body.secret, share_path: body.share_path, created_at: new Date().toISOString() } });
      return { link: `${window.location.origin}${body.share_path}` };
    },
    readDocument: async (_kind, files) => {
      const form = new FormData();
      form.append("file", toBlob(files[0]), files[0].name);
      const res = await fetch("/api/resume", { method: "POST", body: form });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.text) return { error: body?.error ?? `HTTP ${res.status}` };
      patchProfile({ resume: { file_name: body.file_name, pages: body.pages, text: body.text, uploaded_at: new Date().toISOString() }, model_run: null });
      return { spoken: `Got it, I read ${body.pages} page${body.pages === 1 ? "" : "s"} of ${body.file_name}. Skip what it already covers.`, text: body.text, name: body.file_name };
    },
    recommend: async () => {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profileRef.current),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.top3) return { error: body?.error ?? `HTTP ${res.status}`, questions: body?.problems };
      patchProfile({ model_run: { result: body.result, engine_ms: body.engine_ms, ran_at: new Date().toISOString(), top3: body.top3, note: body.note } });
      const picks = (body.top3 as TopPick[]).map(toPick);
      return { picks, spoken: spokenPicks(picks, Object.fromEntries((body.top3 as TopPick[]).map((t) => [t.name, t.thesis ?? undefined])), body.note ?? undefined) };
    },
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="About you" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[820px] px-6 pt-10 pb-24">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="display text-[36px] leading-[0.95] sm:text-[44px]">Talk it through</h1>
            <button type="button" onClick={onType} className="btn btn-secondary btn-sm">
              Type instead
            </button>
          </div>
          <VoiceOnboarding
            onState={onState}
            onStep={onStep}
            actions={actions}
            onHandoff={(target) => router.push(target === "editor" ? "/build" : "/launch")}
          />
        </div>
      </div>
    </div>
  );
}
