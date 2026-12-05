import { Extension, Node, ReactNodeViewRenderer, mergeAttributes } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import { GAP_RE } from "@/lib/build/assist";
import { NoteView, PageBreakView } from "./NoteView";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    note: { insertNote: () => ReturnType };
    pageBreak: { insertPageBreak: () => ReturnType };
  }
}

/** A writer's note: what a section needs. Shown in the editor, never in the PDF. */
export const Note = Node.create({
  name: "note",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: 'div[data-type="note"]' }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "note" }), 0],
  addNodeView: () => ReactNodeViewRenderer(NoteView),
  addCommands() {
    return {
      insertNote:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: "note", content: [{ type: "paragraph", content: [{ type: "text", text: "Note to self: " }] }] }),
    };
  },
});

/** Starts a new page in the PDF. */
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-type="page-break"]' }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-type": "page-break" })],
  addNodeView: () => ReactNodeViewRenderer(PageBreakView),
  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ commands }) =>
          commands.insertContent([{ type: "pageBreak" }, { type: "paragraph" }]),
    };
  },
});

function gapDecorations(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const m of node.text.matchAll(GAP_RE)) {
      const from = pos + (m.index ?? 0);
      decos.push(Decoration.inline(from, from + m[0].length, { class: "gap" }));
    }
  });
  return DecorationSet.create(doc, decos);
}

const gapsKey = new PluginKey<DecorationSet>("gaps");

/** Marks every [ADD: ...] gap so the creator can see what's left to fill in. */
export const Gaps = Extension.create({
  name: "gaps",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: gapsKey,
        state: {
          init: (_, { doc }) => gapDecorations(doc),
          apply: (tr, old) => (tr.docChanged ? gapDecorations(tr.doc) : old),
        },
        props: { decorations: (state) => gapsKey.getState(state) },
      }),
    ];
  },
});
