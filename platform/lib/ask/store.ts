/**
 * Server only. Forms and their answers as JSON files under platform/.data/
 * (gitignored: it holds real people's answers). Good for local and venue-wifi
 * demos; swap for Supabase when storage is set up.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { FormAnswers, FormResponse, NetworkNode, PublicForm } from "./form";
import { defaultQuestions, forwardQuestions, type Pitch, type Question } from "./questions";

const DIR = path.join(process.cwd(), ".data", "forms");

/** How far a forwarded form can travel: friend, their friend, one more hop. */
export const MAX_DEGREE = 3;

type StoredForm = Omit<PublicForm, "questions" | "degree" | "referrer_name" | "reach_target"> & {
  /** Absent on forms made before questions were generated. */
  questions?: Question[];
  secret: string;
  opens: number;
  responses: FormResponse[];
  degree?: number;
  referrer_name?: string | null;
  parent_form_id?: string | null;
  parent_response_id?: string | null;
  root_form_id?: string;
  reach_target?: string | null;
  /** Role, proof, offer, and price. Later hops ask about this, not about knowing the creator. */
  pitch?: Pitch | null;
  /** One next-hop form per answer, so the same person doesn't mint two links. */
  passes?: { response_id: string; form_id: string }[];
};

const id = (bytes: number) => randomBytes(bytes).toString("base64url");
const isId = (v: string) => /^[A-Za-z0-9_-]{6,40}$/.test(v);
const file = (formId: string) => path.join(DIR, `${formId}.json`);

// One write at a time per process, so two answers landing together don't clobber each other.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => undefined);
  return next;
}

async function read(formId: string): Promise<StoredForm | null> {
  if (!isId(formId)) return null;
  try {
    return JSON.parse(await fs.readFile(file(formId), "utf8")) as StoredForm;
  } catch {
    return null;
  }
}

async function write(form: StoredForm) {
  await fs.mkdir(DIR, { recursive: true });
  const tmp = `${file(form.id)}.${id(4)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(form, null, 1));
  await fs.rename(tmp, file(form.id));
}

export async function createForm(
  creatorFirstName: string,
  questions: Question[] | null,
  reachTarget: string | null = null,
  pitch: Pitch | null = null,
  demo = false,
): Promise<{ form: PublicForm; secret: string }> {
  const first = creatorFirstName.trim().split(/\s+/)[0]?.slice(0, 40) || "Your friend";
  const formId = id(6);
  const form: StoredForm = {
    id: formId,
    creator_first_name: first,
    created_at: new Date().toISOString(),
    questions: questions ?? defaultQuestions(first),
    secret: id(18),
    opens: 0,
    responses: [],
    degree: 1,
    referrer_name: null,
    parent_form_id: null,
    parent_response_id: null,
    root_form_id: formId,
    reach_target: reachTarget,
    pitch,
    passes: [],
    ...(demo ? { demo: true } : {}),
  };
  await serial(() => write(form));
  return { form: publicForm(form), secret: form.secret };
}

const publicForm = (form: StoredForm): PublicForm => ({
  id: form.id,
  creator_first_name: form.creator_first_name,
  created_at: form.created_at,
  questions: form.questions ?? defaultQuestions(form.creator_first_name),
  degree: form.degree ?? 1,
  referrer_name: form.referrer_name ?? null,
  reach_target: form.reach_target ?? null,
  demo: form.demo === true,
});

export async function getPublicForm(formId: string): Promise<PublicForm | null> {
  const form = await read(formId);
  return form && publicForm(form);
}

export async function recordOpen(formId: string): Promise<boolean> {
  return serial(async () => {
    const form = await read(formId);
    if (!form) return false;
    form.opens += 1;
    await write(form);
    return true;
  });
}

export async function addResponse(formId: string, answers: FormAnswers): Promise<FormResponse | null> {
  return serial(async () => {
    const form = await read(formId);
    if (!form) return null;
    if (form.responses.length >= 500) throw new Error("This form is full.");
    const response: FormResponse = { ...answers, id: id(6), form_id: formId, created_at: new Date().toISOString() };
    form.responses.push(response);
    await write(form);
    return response;
  });
}

/** Saves the offer facts on the creator's own link, so the next hop can use them. */
export async function setPitch(formId: string, secret: string, pitch: Pitch): Promise<boolean> {
  return serial(async () => {
    const form = await read(formId);
    if (!form || (form.degree ?? 1) !== 1) return false;
    const a = Buffer.from(form.secret);
    const b = Buffer.from(secret);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
    form.pitch = pitch;
    await write(form);
    return true;
  });
}

/**
 * The next hop. The person who just answered gets a new link with different,
 * shorter questions. One link per answer. Null when the chain is already at its end.
 */
export async function passOn(
  formId: string,
  responseId: string,
): Promise<{ share_path: string; degree: number } | null> {
  return serial(async () => {
    const form = await read(formId);
    if (!form) return null;
    const degree = form.degree ?? 1;
    if (degree >= MAX_DEGREE) return null;
    const response = form.responses.find((r) => r.id === responseId);
    if (!response) return null;
    const existing = form.passes?.find((p) => p.response_id === responseId);
    if (existing) return { share_path: `/api/forms/${existing.form_id}/go`, degree: degree + 1 };
    const referrer = response.first_name || "Someone";
    const nextDegree = degree + 1;
    const childId = id(6);
    const child: StoredForm = {
      id: childId,
      creator_first_name: form.creator_first_name,
      created_at: new Date().toISOString(),
      questions: forwardQuestions(nextDegree, form.pitch ?? null, form.reach_target ?? null),
      secret: id(18),
      opens: 0,
      responses: [],
      degree: nextDegree,
      referrer_name: referrer,
      parent_form_id: form.id,
      parent_response_id: responseId,
      root_form_id: form.root_form_id ?? form.id,
      reach_target: form.reach_target ?? null,
      pitch: form.pitch ?? null,
      passes: [],
      ...(form.demo ? { demo: true } : {}),
    };
    await write(child);
    form.passes = [...(form.passes ?? []), { response_id: responseId, form_id: childId }];
    await write(form);
    return { share_path: `/api/forms/${childId}/go`, degree: nextDegree };
  });
}

/** The creator's graph: them, everyone who answered, and each hop those people sent on. */
export async function getNetwork(formId: string, secret: string): Promise<{ nodes: NetworkNode[] } | null> {
  const root = await read(formId);
  if (!root || (root.degree ?? 1) !== 1) return null;
  const a = Buffer.from(root.secret);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const nodes: NetworkNode[] = [];
  const walk = async (form: StoredForm, parent: string) => {
    const degree = form.degree ?? 1;
    for (const r of form.responses) {
      nodes.push({
        id: r.id,
        name: r.first_name || "Someone",
        degree,
        tie: r.tie,
        would_buy: r.would_buy,
        price: r.price ?? null,
        parent,
        help_with: r.help_with,
        vouch: r.vouch ?? "",
        products: Object.entries(r.product_interest ?? {}).map(([name, answer]) => ({ name, answer })),
        intros: r.intro?.names ?? [],
        intro_contacts: (r.intro?.names ?? []).map((_, i) => r.intro?.contacts?.[i] ?? null),
        intro_mode: r.intro?.mode ?? null,
        contact: r.contact ?? null,
        reaction: r.choices?.react?.[0] ?? null,
        passed_on: !!form.passes?.some((p) => p.response_id === r.id),
        said: saidOf(form, r),
      });
      const pass = form.passes?.find((p) => p.response_id === r.id);
      if (!pass) continue;
      const child = await read(pass.form_id);
      if (child) await walk(child, r.id);
    }
  };
  await walk(root, "you");
  return { nodes };
}

/** The words they picked, plus any name or sentence the choices don't carry. */
function saidOf(form: StoredForm, r: FormResponse): { question: string; answer: string }[] {
  const lines: { question: string; answer: string }[] = [];
  const questions = form.questions ?? [];
  if (r.choices && questions.length) {
    for (const q of questions) {
      const labels = (r.choices[q.id] ?? [])
        .map((id) => q.options.find((o) => o.id === id)?.label)
        .filter((x): x is string => !!x);
      if (labels.length) lines.push({ question: q.title, answer: labels.join(" · ") });
    }
  }
  if (!lines.length) {
    if (r.help_with) lines.push({ question: "What they'd come to you for", answer: r.help_with });
    if (r.would_buy) lines.push({ question: "Would they want it", answer: r.would_buy === "yes" ? "Yes" : r.would_buy === "maybe" ? "Maybe" : "Not for them" });
    for (const [name, answer] of Object.entries(r.product_interest ?? {})) {
      lines.push({ question: name, answer: answer === "yes" ? "Yes, I'd buy it" : answer === "maybe" ? "Maybe" : answer === "free" ? "Only if it were free" : "Not for me" });
    }
  }
  if (r.price != null && r.would_buy !== "no" && !lines.some((l) => l.answer.includes(`$${r.price}`))) {
    lines.push({ question: "Fair price", answer: r.price === 0 ? "Free" : `$${r.price}` });
  }
  if (r.intro?.names.length && !lines.some((l) => l.answer.includes(r.intro!.names[0]!))) {
    lines.push({ question: "Who they named", answer: r.intro.names.join(", ") });
  }
  if (r.vouch && !lines.some((l) => l.answer === r.vouch)) lines.push({ question: "In their words", answer: r.vouch });
  return lines;
}

/** The creator's view. Needs the secret returned when the form was made. */
export async function getOwnerView(
  formId: string,
  secret: string,
): Promise<{ opens: number; responses: FormResponse[]; questions: Question[] } | null> {
  const form = await read(formId);
  if (!form) return null;
  const a = Buffer.from(form.secret);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { opens: form.opens, responses: form.responses, questions: publicForm(form).questions };
}

/** Every stored form in a creator's tree (their form and each hop passed on), for the demo snapshot. */
export async function exportTree(formId: string, secret: string): Promise<StoredForm[] | null> {
  const root = await read(formId);
  if (!root) return null;
  const a = Buffer.from(root.secret);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const out: StoredForm[] = [];
  const walk = async (form: StoredForm) => {
    out.push(form);
    for (const p of form.passes ?? []) {
      const child = await read(p.form_id);
      if (child) await walk(child);
    }
  };
  await walk(root);
  return out;
}

/**
 * Writes a fresh copy of snapshot forms (new ids and secrets, same answers), so every demo load
 * gets its own form and QR code: a rehearsal or a teammate's test never touches the one on stage.
 * Returns old id → new { id, secret }.
 */
export async function cloneForms(forms: unknown[]): Promise<Map<string, { id: string; secret: string }>> {
  const valid = (forms as StoredForm[]).filter((f) => f && typeof f.id === "string" && isId(f.id) && typeof f.secret === "string");
  const map = new Map(valid.map((f) => [f.id, { id: id(6), secret: id(18) }]));
  const to = (old: string | null | undefined) => (old ? (map.get(old)?.id ?? old) : old);
  const now = new Date().toISOString();
  for (const f of valid) {
    const n = map.get(f.id)!;
    const copy: StoredForm = {
      ...f,
      id: n.id,
      secret: n.secret,
      created_at: now,
      opens: f.opens ?? 0,
      responses: (f.responses ?? []).map((r) => ({ ...r, form_id: n.id })),
      parent_form_id: to(f.parent_form_id) ?? null,
      root_form_id: to(f.root_form_id) ?? n.id,
      passes: (f.passes ?? []).map((p) => ({ ...p, form_id: to(p.form_id)! })),
    };
    await serial(() => write(copy));
  }
  return map;
}

// ---------- the stage form: one live demo form shared by every demo load ----------

/** Not a .json file, so it can never be read as a form. */
const STAGE_FILE = path.join(DIR, "stage.pointer");
let stageLock: Promise<{ id: string; secret: string }> | null = null;

/**
 * The one form the live demo uses all day: every "Load Seif's demo" (any browser) points at it
 * and /qr sends phones to it, so answers from tests and both judging rounds pile up in one place.
 * Made once from the snapshot's forms (the sample answers), then kept on the volume. When the
 * snapshot changes (a redeploy with new sample answers), it's remade from the new snapshot and
 * every real answer so far carries over, so the room's answers are never lost.
 */
export function stageForm(forms: unknown[], rootId: string): Promise<{ id: string; secret: string }> {
  const seed = createHash("sha256").update(JSON.stringify(forms)).digest("hex").slice(0, 16);
  const run = async () => {
    let old: StoredForm | null = null;
    try {
      const ptr = JSON.parse(await fs.readFile(STAGE_FILE, "utf8")) as { id: string; secret: string; seed?: string };
      const form = await read(ptr.id);
      if (form && form.secret === ptr.secret) {
        if (ptr.seed === seed) return { id: ptr.id, secret: ptr.secret };
        old = form;
      }
    } catch {
      /* no stage form yet */
    }
    const map = await cloneForms(forms);
    const root = map.get(rootId);
    if (!root) throw new Error("The demo snapshot has no form to copy.");
    if (old) {
      // Keep the real answers (anything that isn't one of the snapshot's sample answers).
      const fresh = await read(root.id);
      const seeds = new Set((fresh?.responses ?? []).map((r) => r.id));
      const real = old.responses.filter((r) => !seeds.has(r.id)).map((r) => ({ ...r, form_id: root.id }));
      if (fresh) await serial(() => write({ ...fresh, opens: Math.max(fresh.opens ?? 0, old!.opens ?? 0), responses: [...fresh.responses, ...real] }));
    }
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(STAGE_FILE, JSON.stringify({ ...root, seed }));
    return root;
  };
  // One at a time, so two loads at once can't make two stage forms.
  const next = (stageLock ?? Promise.resolve()).catch(() => undefined).then(run);
  stageLock = next;
  return next;
}
