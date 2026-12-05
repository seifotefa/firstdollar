import { extractText, getDocumentProxy } from "unpdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_CHARS = 40_000;

/**
 * POST /api/resume  (multipart, field "file")  →  { file_name, pages, text }
 * Reads the text out of a PDF or plain-text résumé. Nothing is stored on the
 * server; the browser keeps the text on the profile for the AI step to read.
 */
export async function POST(req: Request) {
  let file: File | null = null;
  try {
    const form = await req.formData();
    const value = form.get("file");
    file = value instanceof File ? value : null;
  } catch {
    /* handled below */
  }
  if (!file) return Response.json({ error: "Attach a file." }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "That file is over 5 MB." }, { status: 413 });

  const name = file.name.toLowerCase();
  const isPdf = file.type === "application/pdf" || name.endsWith(".pdf");
  const isText = file.type.startsWith("text/") || /\.(txt|md)$/.test(name);
  if (!isPdf && !isText) {
    return Response.json({ error: "Upload a PDF or a .txt file. From Word or Google Docs, export as PDF." }, { status: 415 });
  }

  try {
    let text: string;
    let pages = 1;
    if (isPdf) {
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      const out = await extractText(pdf, { mergePages: true });
      text = out.text;
      pages = out.totalPages;
    } else {
      text = await file.text();
    }

    text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_CHARS);
    if (text.length < 40) {
      return Response.json(
        { error: "We couldn't read any text in that file. If it's a scan, export a text PDF instead." },
        { status: 422 },
      );
    }
    return Response.json({ file_name: file.name, pages, text });
  } catch (err) {
    console.error("[resume]", err);
    return Response.json({ error: "We couldn't read that file." }, { status: 422 });
  }
}
