// Server-side voice routes (Node runtime). platform-agent mounts each as a one-line Next.js handler:
//   export const GET  = async () => toResponse(await voiceSignedUrlRoute());
//   export const POST = async (req: Request) => toResponse(await voiceStepRoute(await req.json()));
// The ElevenLabs API key stays here; the browser only ever sees a short-lived signed URL.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { readInsightsScreenshots } from "../src/audience";
import { type ApiResult, isError, toResponse } from "../src/http";
import { documentText } from "../src/interview";
import { ProfileIncompleteError, recommendTop3 } from "../src/recommend";
import { buildVoiceProfile, strongestFactor, validateProfile, viewsPerPost } from "./extract";
import { type PickSummary, STEPS, type UploadKind, type VoiceOnboardingState, setStep } from "./state";

export { toResponse, isError };

const ELEVEN = "https://api.elevenlabs.io/v1/convai";

// ---------- signed URL ----------

/** GET /api/voice/signed-url -> { signedUrl } (valid 15 minutes; the session can run longer). */
export async function getSignedUrl(): Promise<ApiResult<{ signedUrl: string }>> {
  const key = process.env.ELEVENLABS_API_KEY;
  const agentId = process.env.ELEVENLABS_AGENT_ID;
  if (!key || !agentId) return { error: "voice is not configured: set ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID (run npm run voice:sync -w ai)" };
  try {
    const res = await fetch(`${ELEVEN}/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`, {
      headers: { "xi-api-key": key },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { signed_url?: string; detail?: unknown };
    if (!res.ok || !body.signed_url) return { error: `ElevenLabs signed URL failed (${res.status})` };
    return { signedUrl: body.signed_url };
  } catch (err) {
    return { error: `ElevenLabs unreachable: ${(err as Error).message}` };
  }
}
export const voiceSignedUrlRoute = getSignedUrl;

// ---------- bodies ----------

const StateSchema = z
  .object({
    version: z.literal(1),
    sessionId: z.string().min(1).max(100),
    creatorId: z.string(),
    step: z.enum(STEPS),
    transcript: z.array(z.object({ i: z.number(), role: z.enum(["user", "agent"]), text: z.string().max(5000) }).passthrough()).max(600),
  })
  .passthrough();
const parseState = (v: unknown) => StateSchema.parse(v) as unknown as VoiceOnboardingState;

async function run<T>(fn: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof z.ZodError) return { error: `invalid request: ${z.prettifyError(err)}` };
    if (err instanceof ProfileIncompleteError) return { error: err.message, problems: err.problems, questions: err.questions };
    return { error: (err as Error).message || "unexpected error" };
  }
}

const QUESTION_FOR: [RegExp, string][] = [
  [/followers/, "How many followers do you have?"],
  [/avg_views_per_post/, "Roughly how many views does a typical post get?"],
  [/hours_per_week/, "How many hours a week can you spend on this?"],
  [/calls/, "Are you open to one-on-one calls?"],
];
const ask = (problems: string[]) => problems.map((p) => QUESTION_FOR.find(([r]) => r.test(p))?.[1] ?? p);

// ---------- step change ----------

/**
 * POST /api/voice/step  body: { state, step } -> { state, spoken }
 * Runs extraction for what's been said so far, then moves to `step`. Leaving "about" reveals the
 * strongest factor; leaving "people" reveals reach. Moving to "product" requires a profile that
 * POST /run accepts; otherwise the state stays put and `spoken` says exactly what's missing.
 */
export function voiceStepRoute(body: unknown): Promise<ApiResult<{ state: VoiceOnboardingState; spoken: string; problems?: string[] }>> {
  return run(async () => {
    const b = z.object({ state: z.unknown(), step: z.enum(STEPS) }).parse(body);
    let s = parseState(b.state);
    const from = s.step;
    const target = b.step;
    const lines: string[] = [];
    const needsProfile = STEPS.indexOf(target) >= STEPS.indexOf("people") && STEPS.indexOf(from) <= STEPS.indexOf("people");
    if (needsProfile && s.transcript.some((t) => t.role === "user")) {
      const profile = await buildVoiceProfile(s);
      s = { ...s, profile };
      if (from === "about") {
        const win = strongestFactor(profile);
        if (win) {
          s = { ...s, strengths: win, card: { type: "strength", ...win } };
          lines.push(`Quick win to share: their strongest factor is ${win.factor}, in their words: "${win.quote}".`);
        }
      }
      if (target === "product") {
        const problems = await validateProfile(profile);
        if (problems.length) {
          return { state: s, problems, spoken: `Not ready for step 3 yet. Ask for: ${ask(problems).join(" ")}` };
        }
        const v = viewsPerPost(profile);
        if (v) {
          s = { ...s, card: { type: "reach", viewsPerPost: v, followers: profile.audience.followers ?? null } };
          lines.push(`Quick win to share: about ${v.toLocaleString("en-US")} people see each post.`);
        }
      }
    }
    s = setStep(s, target, new Date().toISOString());
    return { state: s, spoken: [`Moved to ${target}.`, ...lines].join(" ") };
  });
}

// ---------- recommendations ----------

function pickSummaries(r: Awaited<ReturnType<typeof recommendTop3>>): PickSummary[] {
  return r.products.map((p) => ({
    rank: p.rank,
    name: p.product.name,
    type: p.product.type,
    price: p.ticket.price,
    targetSegment: p.ticket.target_segment ?? null,
    timeToFirstDollarDays: p.timeToFirstDollarDays,
    pFirstSale: p.pFirstSale,
    expectedRevenue30d: p.expectedRevenue30d,
    creatorHours: p.creatorHours,
    why: p.why,
    ...(p.note ? { note: p.note } : {}),
  }));
}

export function spokenPicks(picks: PickSummary[], theses: Record<string, string | undefined>, note?: string): string {
  const ordinal = ["One", "Two", "Three"];
  const lines = picks.map((p) => {
    const days = Math.max(1, Math.round(p.timeToFirstDollarDays));
    const why = theses[p.name] ?? p.why[0];
    return `${ordinal[p.rank - 1]}: ${p.name}. About ${days} days to a first dollar, ${Math.round(p.pFirstSale * 100)} percent chance of a sale in 30 days.${p.note ? ` Note: ${p.note}.` : ""} Why: ${why}`;
  });
  return `Reveal these one at a time, fastest first. ${lines.join(" ")}${note ? ` Also: ${note}` : ""}`;
}

/** POST /api/voice/recommend  body: { state } -> { state, spoken } (or { problems, questions }) */
export function voiceRecommendRoute(body: unknown): Promise<ApiResult<{ state: VoiceOnboardingState; spoken: string }>> {
  return run(async () => {
    let s = parseState(z.object({ state: z.unknown() }).parse(body).state);
    const profile = s.profile ?? (await buildVoiceProfile(s));
    const r = await recommendTop3(profile);
    const picks = pickSummaries(r);
    const theses = Object.fromEntries(r.products.map((p) => [p.product.name, p.product.thesis]));
    s = { ...s, profile: r.profile, picks, card: { type: "pick", rank: 1 }, updatedAt: new Date().toISOString() };
    return { state: s, spoken: spokenPicks(picks, theses, r.note) };
  });
}

// ---------- uploads ----------

const FileSchema = z.object({ name: z.string().max(300), mime: z.string().max(100), bytesBase64: z.string().max(8_000_000) });

/** POST /api/voice/upload  body: { state, kind, files: [{name, mime, bytesBase64}] } -> { state, spoken } */
export function voiceUploadRoute(body: unknown): Promise<ApiResult<{ state: VoiceOnboardingState; spoken: string }>> {
  return run(async () => {
    const b = z.object({ state: z.unknown(), kind: z.enum(["resume", "linkedin_pdf", "insights_screenshots"]), files: z.array(FileSchema).min(1).max(6) }).parse(body);
    let s = parseState(b.state);
    const kind = b.kind as UploadKind;
    const now = new Date().toISOString();
    if (kind === "insights_screenshots") {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "firstdollar-insights-"));
      try {
        const paths = b.files.map((f, i) => {
          const p = path.join(dir, `insights-${i}${f.mime.includes("png") ? ".png" : f.mime.includes("webp") ? ".webp" : ".jpg"}`);
          fs.writeFileSync(p, Buffer.from(f.bytesBase64, "base64"));
          return p;
        });
        const read = await readInsightsScreenshots(paths);
        const sources = Object.fromEntries(Object.keys(read).map((k) => [`audience.${k}`, `instagram insights screenshots, ${now.slice(0, 10)}`]));
        s = { ...s, audience: { ...s.audience, ...read }, audienceSources: { ...s.audienceSources, ...sources }, updatedAt: now };
        const got = Object.keys(read);
        return { state: s, spoken: got.length ? `Read the screenshots: ${got.join(", ").replace(/_/g, " ")}.` : "I couldn't read numbers from those screenshots. No problem, we can go without them." };
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
    const texts: { name: string; text: string }[] = [];
    for (const f of b.files.slice(0, 2)) {
      const text = await documentText({ name: f.name, mime: f.mime, bytesBase64: f.bytesBase64 });
      if (text?.trim()) texts.push({ name: f.name, text: text.slice(0, 40_000) });
    }
    if (!texts.length) return { state: s, spoken: "I couldn't read that file. Let's just keep talking." };
    s = { ...s, documents: [...s.documents, ...texts.map((t) => ({ kind: kind as "resume" | "linkedin_pdf", ...t }))], updatedAt: now };
    const profile = await buildVoiceProfile(s);
    s = { ...s, profile, card: { type: "profile" } };
    const roles = profile.experience?.length ?? 0;
    const skills = profile.skills?.length ?? 0;
    return {
      state: s,
      spoken: `Got it. I found ${roles} role${roles === 1 ? "" : "s"} and ${skills} skill${skills === 1 ? "" : "s"}. Skip questions this already answers: ${(profile.experience ?? []).map((e) => e.title).slice(0, 3).join(", ") || "none found"}.`,
    };
  });
}

// ---------- state save/load (file store until platform storage exists) ----------

function storeDir(): string {
  const cwd = process.cwd();
  const base = path.basename(cwd) === "ai" ? cwd : fs.existsSync(path.join(cwd, "ai", "src")) ? path.join(cwd, "ai") : path.join(cwd, "..", "ai");
  return process.env.FIRSTDOLLAR_STORE_DIR ? path.join(process.env.FIRSTDOLLAR_STORE_DIR, "voice") : path.join(base, ".store", "voice");
}
const safeId = (id: string) => id.replace(/[^\w-]/g, "").slice(0, 100);

/** POST /api/voice/state  body: { state } -> { ok: true } */
export function voiceStateSaveRoute(body: unknown): Promise<ApiResult<{ ok: true }>> {
  return run(async () => {
    const s = parseState(z.object({ state: z.unknown() }).parse(body).state);
    fs.mkdirSync(storeDir(), { recursive: true });
    fs.writeFileSync(path.join(storeDir(), `${safeId(s.sessionId)}.json`), JSON.stringify(s));
    return { ok: true as const };
  });
}

/** GET /api/voice/state?sessionId=... -> { state | null } */
export function voiceStateLoadRoute(sessionId: string): Promise<ApiResult<{ state: VoiceOnboardingState | null }>> {
  return run(async () => {
    try {
      return { state: JSON.parse(fs.readFileSync(path.join(storeDir(), `${safeId(sessionId)}.json`), "utf8")) as VoiceOnboardingState };
    } catch {
      return { state: null };
    }
  });
}
