"use client";

import type { ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Columns3,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Rows3,
  ScissorsLineDashed,
  StickyNote,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
} from "lucide-react";

/** Formatting and blocks. A second row appears inside a table. */
export function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      p: e.isActive("paragraph"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
      table: e.isActive("table"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();

  function link() {
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = prompt("Link to", prev ?? "https://");
    if (url === null) return;
    if (!url.trim()) c().extendMarkRange("link").unsetLink().run();
    else c().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  return (
    <div className="shrink-0 border-b border-line bg-white">
      <div className="flex items-center gap-0.5 overflow-x-auto px-3 py-1.5">
        <B label="Undo" onClick={() => c().undo().run()} disabled={!s.undo}><Undo2 /></B>
        <B label="Redo" onClick={() => c().redo().run()} disabled={!s.redo}><Redo2 /></B>
        <Sep />
        <B label="Text" active={s.p && !s.task && !s.bullet && !s.ordered} onClick={() => c().setParagraph().run()}><Pilcrow /></B>
        <B label="Section" active={s.h2} onClick={() => c().toggleHeading({ level: 2 }).run()}><Heading2 /></B>
        <B label="Subheading" active={s.h3} onClick={() => c().toggleHeading({ level: 3 }).run()}><Heading3 /></B>
        <Sep />
        <B label="Bold" active={s.bold} onClick={() => c().toggleBold().run()}><Bold /></B>
        <B label="Italic" active={s.italic} onClick={() => c().toggleItalic().run()}><Italic /></B>
        <B label="Underline" active={s.underline} onClick={() => c().toggleUnderline().run()}><Underline /></B>
        <B label="Strikethrough" active={s.strike} onClick={() => c().toggleStrike().run()}><Strikethrough /></B>
        <B label="Highlight" active={s.highlight} onClick={() => c().toggleHighlight().run()}><Highlighter /></B>
        <B label="Link" active={s.link} onClick={link}><Link2 /></B>
        <Sep />
        <B label="Bulleted list" active={s.bullet} onClick={() => c().toggleBulletList().run()}><List /></B>
        <B label="Numbered list" active={s.ordered} onClick={() => c().toggleOrderedList().run()}><ListOrdered /></B>
        <B label="Checklist" active={s.task} onClick={() => c().toggleTaskList().run()}><ListChecks /></B>
        <B label="Quote" active={s.quote} onClick={() => c().toggleBlockquote().run()}><Quote /></B>
        <Sep />
        <B label="Table" active={s.table} onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><Table2 /></B>
        <B label="Note to self (not printed)" onClick={() => c().insertNote().run()}><StickyNote /></B>
        <B label="Divider" onClick={() => c().setHorizontalRule().run()}><Minus /></B>
        <B label="Page break" onClick={() => c().insertPageBreak().run()}><ScissorsLineDashed /></B>
      </div>
      {s.table && (
        <div className="flex items-center gap-1 overflow-x-auto border-t border-line bg-sidebar px-3 py-1">
          <span className="eyebrow mr-2">Table</span>
          <T onClick={() => c().addRowAfter().run()}><Rows3 /> Row</T>
          <T onClick={() => c().addColumnAfter().run()}><Columns3 /> Column</T>
          <T onClick={() => c().deleteRow().run()}>Delete row</T>
          <T onClick={() => c().deleteColumn().run()}>Delete column</T>
          <T onClick={() => c().toggleHeaderRow().run()}>Header row</T>
          <T onClick={() => c().deleteTable().run()} danger><Trash2 /> Delete table</T>
        </div>
      )}
    </div>
  );
}

function B({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`grid size-8 shrink-0 place-items-center [&_svg]:size-4 [&_svg]:stroke-[2] disabled:opacity-30 ${active ? "bg-ink text-white" : "text-ink-soft hover:bg-hover hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

function T({ onClick, danger, children }: { onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-7 shrink-0 items-center gap-1 px-2 text-[12px] font-semibold hover:bg-hover [&_svg]:size-3.5 ${danger ? "ml-auto text-danger" : "text-ink-soft hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" />;
