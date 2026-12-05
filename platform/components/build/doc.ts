import type { Editor } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";
import { GAP_RE } from "@/lib/build/assist";

export type DocSection = {
  heading: string;
  /** Position of the heading node. */
  pos: number;
  /** End of the section (start of the next h2, or the end of the doc). */
  end: number;
  /** Words the creator has written (writer's notes left out). */
  words: number;
  gaps: number;
  subheadings: { heading: string; pos: number }[];
};

/** Text of a node with writer's notes left out. */
export function prose(node: PMNode): string {
  if (node.type.name === "note") return "";
  if (node.isText) return node.text ?? "";
  const parts: string[] = [];
  node.forEach((child) => parts.push(prose(child)));
  return parts.join(node.isBlock && node.childCount && !node.isTextblock ? "\n" : "");
}

export const countWords = (s: string) => (s.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;
export const countGaps = (s: string) => (s.match(GAP_RE) ?? []).length;

/** The document split at every h2. Content before the first h2 is left out. */
export function sections(doc: PMNode): DocSection[] {
  const out: DocSection[] = [];
  let current: DocSection | null = null;
  let body: string[] = [];
  const close = (end: number) => {
    if (!current) return;
    const text = body.join("\n");
    current.end = end;
    current.words = countWords(text);
    current.gaps = countGaps(text);
    out.push(current);
  };
  doc.forEach((node, offset) => {
    if (node.type.name === "heading" && node.attrs.level === 2) {
      close(offset);
      current = { heading: node.textContent, pos: offset, end: doc.content.size, words: 0, gaps: 0, subheadings: [] };
      body = [];
      return;
    }
    if (!current) return;
    if (node.type.name === "heading") current.subheadings.push({ heading: node.textContent, pos: offset });
    body.push(prose(node));
  });
  close(doc.content.size);
  return out;
}

export function sectionAt(doc: PMNode, pos: number): DocSection | null {
  const all = sections(doc);
  return [...all].reverse().find((s) => s.pos <= pos) ?? all[0] ?? null;
}

/** The section's text for the assistant: heading-free, notes left out. */
export function sectionText(doc: PMNode, s: DocSection): string {
  const parts: string[] = [];
  doc.nodesBetween(s.pos, s.end, (node, pos) => {
    if (pos === s.pos) return false;
    if (pos < s.pos || pos >= s.end) return false;
    if (node.isBlock && node.type.name !== "doc") {
      if (node.type.name === "note") return false;
      if (node.isTextblock) {
        parts.push(prose(node));
        return false;
      }
    }
    return true;
  });
  return parts.filter((p) => p.trim()).join("\n");
}

export function docStats(doc: PMNode) {
  const text = prose(doc);
  return { words: countWords(text), gaps: countGaps(text) };
}

/** Finds `quote` in the document's text and returns its range, if it sits inside one text block. */
export function findText(editor: Editor, quote: string): { from: number; to: number } | null {
  const needle = quote.trim();
  if (!needle) return null;
  let hit: { from: number; to: number } | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (hit) return false;
    if (!node.isTextblock) return true;
    const text = node.textContent;
    const i = text.indexOf(needle);
    if (i < 0) return false;
    // Map the text offset to a document position, walking the inline children.
    let seen = 0;
    node.forEach((child, offset) => {
      if (hit || !child.isText) {
        seen += child.isText ? 0 : child.textContent.length;
        return;
      }
      const len = child.text!.length;
      if (i >= seen && i < seen + len) hit = { from: pos + 1 + offset + (i - seen), to: pos + 1 + offset + (i - seen) + needle.length };
      seen += len;
    });
    return false;
  });
  return hit;
}

/** Scrolls the editor to a position and puts the cursor there. */
export function jumpTo(editor: Editor, pos: number) {
  editor.chain().focus().setTextSelection(pos + 1).run();
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: "smooth", block: "start" });
}
