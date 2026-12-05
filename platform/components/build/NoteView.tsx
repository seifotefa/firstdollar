"use client";

import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { X } from "lucide-react";

/** A writer's note with a one-click remove. */
export function NoteView({ deleteNode }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper data-type="note" className="group relative">
      <button
        type="button"
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => deleteNode()}
        className="absolute top-1.5 right-1.5 inline-flex h-6 items-center gap-1 px-1.5 font-mono text-[10px] tracking-[0.12em] text-faint uppercase opacity-60 hover:bg-white hover:text-ink hover:opacity-100 group-hover:opacity-100"
        title="Remove this note"
      >
        <X className="size-3" strokeWidth={2.5} /> Remove
      </button>
      <NodeViewContent />
    </NodeViewWrapper>
  );
}

/** A page break you can remove by clicking it. */
export function PageBreakView({ deleteNode }: ReactNodeViewProps) {
  return (
    <NodeViewWrapper data-type="page-break" className="group">
      <button
        type="button"
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => deleteNode()}
        className="absolute top-[-11px] right-0 inline-flex h-5 items-center gap-1 bg-white px-1.5 font-mono text-[10px] tracking-[0.12em] text-faint uppercase opacity-0 hover:text-ink group-hover:opacity-100"
        title="Remove page break"
      >
        <X className="size-3" strokeWidth={2.5} /> Remove
      </button>
    </NodeViewWrapper>
  );
}
