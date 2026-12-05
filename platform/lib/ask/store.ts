/**
 * Server only. Forms and their answers as JSON files under platform/.data/
 * (gitignored: it holds real people's answers). Good for local and venue-wifi
 * demos; swap for Supabase when storage is set up.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { FormAnswers, FormResponse, PublicForm } from "./form";
import { defaultQuestions, type Question } from "./questions";

const DIR = path.join(process.cwd(), ".data", "forms");

type StoredForm = Omit<PublicForm, "questions"> & {
  /** Absent on forms made before questions were generated. */
  questions?: Question[];
  secret: string;
  opens: number;
  responses: FormResponse[];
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
): Promise<{ form: PublicForm; secret: string }> {
  const first = creatorFirstName.trim().split(/\s+/)[0]?.slice(0, 40) || "Your friend";
  const form: StoredForm = {
    id: id(6),
    creator_first_name: first,
    created_at: new Date().toISOString(),
    questions: questions ?? defaultQuestions(first),
    secret: id(18),
    opens: 0,
    responses: [],
  };
  await serial(() => write(form));
  return { form: publicForm(form), secret: form.secret };
}

const publicForm = ({ id, creator_first_name, created_at, questions }: StoredForm): PublicForm => ({
  id,
  creator_first_name,
  created_at,
  questions: questions ?? defaultQuestions(creator_first_name),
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
