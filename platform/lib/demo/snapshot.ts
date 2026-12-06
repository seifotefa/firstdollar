"use client";

/** Browser keys the journey lives under (lib/profile/store.tsx, ai/voice). */
const STATE_KEY = "firstdollar:v1";
const VOICE_KEY = "firstdollar:voice:v1";
/** Set once /about?demo is opened, so the demo buttons stay in the sidebar on every page. */
export const DEMO_TOOLS_KEY = "firstdollar:demo-tools";

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Loads Seif's saved journey: forms go to the server, the rest into this browser, then a full reload. */
export async function loadSeifDemo(landOn = "/about"): Promise<string | null> {
  const res = await fetch("/api/demo/load", { method: "POST" }).catch(() => null);
  if (!res?.ok) return res?.status === 404 ? "No demo saved yet." : "Couldn't reach the server.";
  const { state, voice } = (await res.json()) as { state: unknown; voice: unknown };
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
  // /crowd compares live runs with "before the crowd": make that the saved run (preloaded answers).
  const p = (state as { profile?: { ask?: { form_id?: string } | null; model_run?: { answers?: number; best?: unknown; fastest?: unknown } | null } }).profile;
  if (p?.ask?.form_id) {
    const key = `firstdollar:crowd-baseline:${p.ask.form_id}`;
    const run = p.model_run;
    if (run) localStorage.setItem(key, JSON.stringify({ answers: run.answers ?? 0, best: run.best ?? null, fastest: run.fastest ?? run.best ?? null }));
    else localStorage.removeItem(key);
  }
  if (voice) localStorage.setItem(VOICE_KEY, JSON.stringify(voice));
  else localStorage.removeItem(VOICE_KEY);
  window.location.assign(landOn);
  return null;
}

/** Local dev only: freezes this browser's journey into lib/demo/seif.demo.json. */
export async function saveSeifDemo(): Promise<string> {
  const res = await fetch("/api/demo/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ state: read(STATE_KEY), voice: read(VOICE_KEY) }),
  }).catch(() => null);
  if (!res?.ok) return "Save failed.";
  const { forms } = (await res.json()) as { forms: number };
  return `Saved, with ${forms} form${forms === 1 ? "" : "s"}.`;
}
