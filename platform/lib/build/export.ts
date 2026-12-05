/**
 * Turns the creator's document into a print-ready page (cover, contents,
 * body) and opens the browser's print dialog, where "Save as PDF" makes the
 * file the buyer gets. Writer's notes are left out.
 */

import { formatById } from "./formats";
import type { BuildDoc } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const CSS = `
@page { size: letter; margin: 0.85in 0.9in 0.9in; @bottom-center { content: counter(page); font: 500 9pt 'Geist Mono', ui-monospace, monospace; color: #9a9a9a; } }
@page :first { margin: 0; @bottom-center { content: none; } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 400 11pt/1.62 'Geist', ui-sans-serif, system-ui, sans-serif; color: #0a0a0a; }
.cover { height: 11in; padding: 1in 0.9in; display: flex; flex-direction: column; justify-content: space-between; background: #0a0a0a; color: #fff; page-break-after: always; break-after: page; }
.cover .eyebrow { font: 500 9pt 'Geist Mono', monospace; letter-spacing: .14em; text-transform: uppercase; color: rgba(255,255,255,.55); }
.cover h1 { font-size: 46pt; line-height: .95; font-weight: 900; letter-spacing: -.045em; margin: 18pt 0 0; }
.cover .sub { font-size: 15pt; line-height: 1.35; margin-top: 16pt; color: rgba(255,255,255,.75); max-width: 5.5in; }
.cover .by { font-size: 12pt; font-weight: 600; }
.toc { page-break-after: always; break-after: page; }
.toc h2 { margin-top: 0; }
.toc ol { list-style: none; padding: 0; margin: 18pt 0 0; counter-reset: toc; }
.toc li { counter-increment: toc; display: flex; gap: 14pt; padding: 8pt 0; border-bottom: 1px solid #e6e6e6; font-size: 12pt; font-weight: 600; }
.toc li::before { content: counter(toc, decimal-leading-zero); font: 500 10pt 'Geist Mono', monospace; color: #9a9a9a; padding-top: 2pt; }
h2 { font-size: 22pt; line-height: 1.1; font-weight: 900; letter-spacing: -.035em; margin: 30pt 0 10pt; break-after: avoid; }
h3 { font-size: 14pt; line-height: 1.25; font-weight: 700; letter-spacing: -.015em; margin: 20pt 0 6pt; break-after: avoid; }
.body > h2:first-child { margin-top: 0; }
p { margin: 0 0 9pt; orphans: 3; widows: 3; }
ul, ol { margin: 0 0 10pt; padding-left: 18pt; }
li { margin: 2pt 0; } li > p { margin: 0; }
blockquote { margin: 12pt 0; padding: 2pt 0 2pt 14pt; border-left: 3px solid #0a0a0a; font-style: italic; }
mark { background: #f0f0ee; color: inherit; padding: 0 2pt; }
hr { border: 0; border-top: 1px solid #e6e6e6; margin: 18pt 0; }
a { color: inherit; }
ul[data-type="taskList"] { list-style: none; padding-left: 0; }
ul[data-type="taskList"] li { display: flex; gap: 8pt; align-items: flex-start; }
ul[data-type="taskList"] li > label { flex: none; }
ul[data-type="taskList"] li > label input { appearance: none; width: 10pt; height: 10pt; border: 1.25px solid #0a0a0a; margin: 3pt 0 0; }
ul[data-type="taskList"] li > label input:checked { background: #0a0a0a; }
ul[data-type="taskList"] li > div { flex: 1; }
table { border-collapse: collapse; width: 100%; margin: 10pt 0 14pt; font-size: 10pt; break-inside: avoid; }
th, td { border: 1px solid #0a0a0a; padding: 6pt 8pt; vertical-align: top; text-align: left; }
th { background: #0a0a0a; color: #fff; font-weight: 700; }
td p, th p { margin: 0; }
.pb { break-after: page; page-break-after: always; height: 0; }
.gap { background: #fde8eb; color: #c8102e; }
`;

/** The finished document as a standalone HTML page. */
export function printableHtml(build: BuildDoc, bodyHtml: string): string {
  const format = formatById(build.format);
  const tmp = new DOMParser().parseFromString(`<div class="body">${bodyHtml}</div>`, "text/html");
  tmp.querySelectorAll('div[data-type="note"]').forEach((n) => n.remove());
  tmp.querySelectorAll('div[data-type="page-break"]').forEach((n) => n.replaceWith(Object.assign(tmp.createElement("div"), { className: "pb" })));
  // Drop empty trailing paragraphs and empty sections' blank lines.
  tmp.querySelectorAll("p").forEach((p) => {
    if (!p.textContent?.trim() && !p.querySelector("img")) p.remove();
  });
  // Mark unfilled gaps so they're impossible to miss in a proof.
  const walker = tmp.createTreeWalker(tmp.body, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  while (walker.nextNode()) if (/\[ADD:[^\]]*\]/.test(walker.currentNode.nodeValue ?? "")) hits.push(walker.currentNode as Text);
  for (const t of hits) {
    const span = tmp.createElement("span");
    span.innerHTML = esc(t.nodeValue ?? "").replace(/\[ADD:[^\]]*\]/g, (m) => `<span class="gap">${m}</span>`);
    t.replaceWith(...Array.from(span.childNodes));
  }
  const headings = Array.from(tmp.querySelectorAll(".body > h2")).map((h) => h.textContent?.trim() ?? "").filter(Boolean);
  const body = tmp.querySelector(".body")!.outerHTML;
  const { title, subtitle, author } = build.cover;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title || build.product.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600;700;900&family=Geist+Mono:wght@500&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body>
<section class="cover"><div><div class="eyebrow">${esc(format.deliverable)}</div><h1>${esc(title || build.product.name)}</h1>${subtitle ? `<div class="sub">${esc(subtitle)}</div>` : ""}</div>
<div class="by">${esc(author)}</div></section>
${headings.length > 2 ? `<section class="toc"><h2>Contents</h2><ol>${headings.map((h) => `<li>${esc(h)}</li>`).join("")}</ol></section>` : ""}
${body}
</body></html>`;
}

/** Prints the document from a hidden frame, so no pop-up is needed. */
export async function exportPdf(build: BuildDoc, bodyHtml: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(printableHtml(build, bodyHtml));
  doc.close();
  await new Promise((r) => (frame.contentWindow!.document.readyState === "complete" ? r(null) : frame.addEventListener("load", r, { once: true })));
  await Promise.race([doc.fonts.ready, new Promise((r) => setTimeout(r, 2500))]);
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 60_000);
}
