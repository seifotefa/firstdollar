"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { BubbleMenu, FloatingMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { TaskList } from "@tiptap/extension-task-list";
import { TaskItem } from "@tiptap/extension-task-item";
import { TableKit } from "@tiptap/extension-table";
import Highlight from "@tiptap/extension-highlight";
import Typography from "@tiptap/extension-typography";
import { ArrowRight, FileDown, PanelRight, RotateCcw, Sparkles, X } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { SELECTION_ACTIONS, type AssistAction, type AssistRequest, type AssistResponse } from "@/lib/build/assist";
import { creatorContext, hoursPlan, rankedTickets } from "@/lib/build/context";
import { exportPdf } from "@/lib/build/export";
import { formatById } from "@/lib/build/formats";
import type { BuildDoc } from "@/lib/build/types";
import { nextStep } from "@/lib/pathway";
import { useProfile } from "@/lib/profile/store";
import { AssistPanel, type AssistState, type Suggestion } from "./AssistPanel";
import { docStats, sectionAt, sectionText, sections, type DocSection } from "./doc";
import { Gaps, Note, PageBreak } from "./extensions";
import { Options } from "./Options";
import { Toolbar } from "./Toolbar";

const label = (a: AssistAction) =>
  SELECTION_ACTIONS.find((x) => x.id === a)?.label ??
  ({ autofill: "Autofill", continue: "Continue writing", custom: "Your instruction", draft: "Draft from your answers", questions: "Questions", review: "Review", outline: "Plan" } as Record<string, string>)[a] ??
  a;

/** The editor: the creator's document, a toolbar, and the assistant beside it. */
export function Workspace() {
  const router = useRouter();
  const { profile, patchProfile, completeStep, completed } = useProfile();
  const build = profile.build!;
  const format = formatById(build.format);
  const buildRef = useRef(build);
  buildRef.current = build;
  const [saved, setSaved] = useState<"saved" | "saving">("saved");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [assist, setAssist] = useState<AssistState>({});
  const [askFocus, setAskFocus] = useState(0);

  const save = useCallback(
    (patch: Partial<BuildDoc>) => patchProfile({ build: { ...buildRef.current, ...patch, updated_at: new Date().toISOString() } }),
    [patchProfile],
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true } }),
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ node, editor: ed }) => {
          if (node.type.name === "heading") return node.attrs.level === 2 ? "Section title" : "Subheading";
          const $pos = ed.state.selection.$from;
          for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === "note") return "Note to self";
          return "Write here, or ask the assistant for questions to answer…";
        },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
      Highlight,
      Typography.configure({ emDash: false }),
      Note,
      PageBreak,
      Gaps,
    ],
    content: build.doc ?? build.initial_html ?? "",
    editorProps: { attributes: { class: "doc", spellcheck: "true" } },
    onCreate: ({ editor: ed }) => {
      if (!buildRef.current.doc) save({ doc: ed.getJSON(), initial_html: undefined });
    },
    onUpdate: ({ editor: ed }) => {
      setSaved("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        save({ doc: ed.getJSON(), initial_html: undefined });
        setSaved("saved");
      }, 500);
    },
  });

  useEffect(() => () => void (saveTimer.current && clearTimeout(saveTimer.current)), []);

  const view = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      if (!ed) return null;
      const { from, to, empty } = ed.state.selection;
      const sec = sectionAt(ed.state.doc, from);
      return { stats: docStats(ed.state.doc), section: sec?.heading ?? null, sectionPos: sec?.pos ?? -1, hasSelection: !empty && to - from > 1 };
    },
  });

  const ticket = useMemo(() => rankedTickets(profile).find((t) => t.name === build.product.name), [profile, build.product.name]);
  const plan = hoursPlan(ticket);

  /** Everything the assistant may know, from the editor's current state. */
  const makeRequest = useCallback(
    (ed: Editor, action: AssistAction, extra: Partial<AssistRequest> = {}): AssistRequest => {
      const { state } = ed;
      const { from, to, empty } = state.selection;
      const sec = sectionAt(state.doc, from);
      return {
        action,
        product: {
          name: build.product.name,
          type: build.product.type,
          format: format.deliverable,
          price: build.product.price,
          thesis: build.product.thesis,
          target_segment: build.product.target_segment,
        },
        creator: creatorContext(profile),
        outline: sections(state.doc).map((s) => s.heading),
        section: sec ? { heading: sec.heading, text: sectionText(state.doc, sec) } : undefined,
        selection: empty ? undefined : state.doc.textBetween(from, to, "\n") || undefined,
        before: action === "continue" ? state.doc.textBetween(sec?.pos ?? 0, from, "\n") : undefined,
        ...extra,
      };
    },
    [build.product, format.deliverable, profile],
  );

  /** Calls the assistant and puts its answer in the panel. */
  const run = useCallback(
    async (action: AssistAction, extra: Partial<AssistRequest> = {}) => {
      if (!editor) return;
      const req = makeRequest(editor, action, extra);
      const { from, to } = editor.state.selection;
      const sec = sectionAt(editor.state.doc, from);
      // Where a text answer goes: over the selection, after the cursor, or at the end of the section.
      const target: Suggestion["target"] =
        req.selection && action !== "continue" && action !== "draft"
          ? { kind: "replace", from, to, original: req.selection }
          : { kind: "insert", at: action === "draft" && sec ? sec.end : to };

      setDrawer(true);
      setAssist((s) => ({ ...s, busy: label(action), error: undefined, ...(action === "review" ? { notes: undefined } : {}) }));
      try {
        const res = await fetch("/api/build/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
        const body = (await res.json()) as AssistResponse | { error: string };
        if (!res.ok || !("kind" in body)) throw new Error("error" in body ? body.error : "The assistant didn't answer.");
        setAssist((s) => {
          const next: AssistState = { ...s, busy: undefined };
          if (body.kind === "text") next.suggestion = { id: Date.now(), label: label(action), versions: body.versions, target, request: req };
          if (body.kind === "questions") next.questions = { section: sec?.heading ?? "", items: body.questions.map((q) => ({ q, a: "" })) };
          if (body.kind === "notes") next.notes = { section: sec?.heading ?? "", items: body.notes };
          return next;
        });
      } catch (e) {
        setAssist((s) => ({ ...s, busy: undefined, error: (e as Error).message }));
      }
    },
    [editor, makeRequest],
  );

  /**
   * Autofill: writes every empty section from what the creator already said (interview,
   * profile, each section's note), a few at a time. Sections with writing are left alone,
   * and gaps it can't fill come back as [ADD: ...]. Undo (Cmd+Z) takes a section back out.
   */
  const [filling, setFilling] = useState<{ done: number; total: number } | null>(null);
  const autofill = useCallback(async () => {
    if (!editor || filling) return;
    const todo = sections(editor.state.doc)
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.words < 5);
    if (!todo.length) {
      setDrawer(true);
      setAssist((a) => ({ ...a, error: "Every section already has writing. Autofill only fills empty ones." }));
      return;
    }
    setFilling({ done: 0, total: todo.length });
    setAssist((a) => ({ ...a, error: undefined }));
    let failed = 0;
    const queue = [...todo];
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        try {
          const sec = sections(editor.state.doc)[job.i];
          if (!sec) continue;
          const req = { ...makeRequest(editor, "autofill"), section: { heading: sec.heading, text: "" }, selection: undefined, before: undefined, note: noteOf(editor, sec) };
          const res = await fetch("/api/build/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
          const body = (await res.json()) as AssistResponse | { error: string };
          if (!res.ok || !("kind" in body) || body.kind !== "text" || !body.versions[0]) throw new Error();
          // Positions moved while other sections were written: find this one again.
          const now = sections(editor.state.doc)[job.i];
          if (!now || now.heading !== sec.heading || now.words >= 5) continue;
          let empty: { from: number; to: number } | null = null;
          editor.state.doc.forEach((node, offset) => {
            if (offset > now.pos && offset < now.end && node.type.name === "paragraph" && node.content.size === 0) empty = { from: offset, to: offset + node.nodeSize };
          });
          editor.chain().insertContentAt(empty ?? now.end, body.versions[0]).run();
        } catch {
          failed++;
        } finally {
          setFilling((f) => f && { ...f, done: f.done + 1 });
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    setFilling(null);
    if (failed) {
      setDrawer(true);
      setAssist((a) => ({ ...a, error: `${failed} section${failed === 1 ? "" : "s"} didn't fill. Press Autofill again for ${failed === 1 ? "it" : "them"}.` }));
    }
  }, [editor, filling, makeRequest]);

  /** Three alternatives for the title, subtitle or the current section's heading. */
  const loadOptions = useCallback(
    async (field: "title" | "subtitle" | "heading", current: string) => {
      if (!editor) return [];
      const req = makeRequest(editor, "options", { field, current, selection: undefined });
      const res = await fetch("/api/build/assist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
      const body = (await res.json()) as AssistResponse | { error: string };
      if (!res.ok || !("kind" in body) || body.kind !== "options") throw new Error("error" in body ? body.error : "No ideas came back. Try again.");
      return body.options;
    },
    [editor, makeRequest],
  );

  /** Replaces the text of the heading at `pos`. */
  const renameHeading = useCallback(
    (pos: number, text: string) => {
      if (!editor) return;
      const node = editor.state.doc.nodeAt(pos);
      if (!node || node.type.name !== "heading") return;
      editor.view.dispatch(editor.state.tr.insertText(text, pos + 1, pos + 1 + node.content.size));
    },
    [editor],
  );

  const accept = useCallback(
    (mode: "replace" | "insert", html: string) => {
      const sug = assist.suggestion;
      if (!editor || !sug) return;
      const size = editor.state.doc.content.size;
      const t = sug.target;
      if (mode === "replace" && t.kind === "replace" && t.to <= size && editor.state.doc.textBetween(t.from, t.to, "\n") === t.original) {
        editor.chain().focus().insertContentAt({ from: t.from, to: t.to }, html).run();
      } else {
        const at = Math.min(t.kind === "replace" ? t.to : t.at, size);
        // Insert after the block the position sits in, so text never lands mid-sentence.
        const $at = editor.state.doc.resolve(at);
        const after = $at.depth > 0 ? $at.after(1) : at;
        editor.chain().focus().insertContentAt(Math.min(after, size), html).run();
      }
      setAssist((s) => ({ ...s, suggestion: undefined }));
    },
    [editor, assist.suggestion],
  );

  const stats = view?.stats ?? { words: 0, gaps: 0 };
  const done = completed.includes("build");

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Build it"
        next={false}
        actions={
          <>
            <span className="eyebrow hidden sm:inline">{saved === "saving" ? "Saving…" : "Saved"}</span>
            <button
              type="button"
              onClick={() => void autofill()}
              disabled={!editor || !!filling}
              title="Write every empty section from what you've already said"
              className="btn btn-secondary btn-sm"
            >
              <Sparkles className="size-3.5" strokeWidth={2.25} /> {filling ? `Writing ${filling.done}/${filling.total}…` : "Autofill"}
            </button>
            <button type="button" onClick={() => editor && exportPdf(build, editor.getHTML())} className="btn btn-secondary btn-sm">
              <FileDown className="size-3.5" strokeWidth={2.25} /> PDF
            </button>
            <button type="button" onClick={() => setDrawer((d) => !d)} className="btn btn-secondary btn-sm xl:hidden" aria-label="Assistant">
              <PanelRight className="size-3.5" strokeWidth={2.25} />
            </button>
            <button
              type="button"
              onClick={() => {
                completeStep("build");
                router.push(nextStep("build")!.href);
              }}
              className="btn btn-primary btn-sm"
            >
              {done ? "Launch week" : "It's ready"} <ArrowRight className="size-3.5" strokeWidth={2.5} />
            </button>
          </>
        }
      />

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {editor && <Toolbar editor={editor} />}
          <div className="min-h-0 flex-1 overflow-y-auto bg-sidebar" id="build-scroll">
            <div className="mx-auto my-6 w-full max-w-[760px] bg-white px-6 pt-12 pb-32 shadow-[0_0_0_1px_var(--color-line)] sm:my-10 sm:px-14">
              <Cover build={build} onChange={(cover) => save({ cover })} loadOptions={loadOptions} />
              {editor && <Menus editor={editor} run={run} onAsk={() => setAskFocus((n) => n + 1)} />}
              <EditorContent editor={editor} />
            </div>
          </div>
          <footer className="flex h-9 shrink-0 items-center gap-4 border-t border-line bg-white px-4 font-mono text-[11px] text-muted">
            <span>{stats.words.toLocaleString()} words</span>
            <span className="hidden sm:inline">~{Math.max(1, Math.round(stats.words / 350))} pages</span>
            <span className="hidden sm:inline">
              Goal {format.target_words.toLocaleString()}
              <span className="ml-2 inline-block h-1 w-16 bg-line align-middle">
                <span className="block h-full bg-ink" style={{ width: `${Math.min(100, (stats.words / format.target_words) * 100)}%` }} />
              </span>
            </span>
            {stats.gaps > 0 && <span className="text-danger">{stats.gaps} to fill in</span>}
            <span className="ml-auto hidden md:inline">{format.deliverable}</span>
          </footer>
        </div>

        {drawer && <button type="button" aria-label="Close assistant" onClick={() => setDrawer(false)} className="fixed inset-0 z-30 bg-black/20 xl:hidden" />}
        <aside
          className={`${drawer ? "flex" : "hidden"} fixed inset-y-0 right-0 z-40 w-[min(380px,100vw)] flex-col border-l border-line bg-white xl:static xl:z-auto xl:flex xl:w-[360px]`}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4 xl:hidden">
            <span className="eyebrow text-ink">Assistant</span>
            <button type="button" onClick={() => setDrawer(false)} aria-label="Close" className="grid size-8 place-items-center hover:bg-hover">
              <X className="size-4" />
            </button>
          </div>
          {editor && (
            <AssistPanel
              editor={editor}
              state={assist}
              setState={setAssist}
              run={run}
              accept={accept}
              section={view?.section ?? null}
              sectionPos={view?.sectionPos ?? -1}
              loadOptions={loadOptions}
              renameHeading={renameHeading}
              hasSelection={view?.hasSelection ?? false}
              askFocus={askFocus}
              plan={plan}
              budget={profile.model_run?.result.hours_budget_30_days ?? null}
            />
          )}
          <div className="border-t border-line px-4 py-3">
            <button
              type="button"
              onClick={() => {
                if (confirm("Start over? This deletes what you've written for this product.")) patchProfile({ build: null });
              }}
              className="eyebrow inline-flex items-center gap-1.5 hover:text-danger"
            >
              <RotateCcw className="size-3" strokeWidth={2.5} /> Start over
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** The writer's note(s) in a section: what the section is for. */
function noteOf(editor: Editor, sec: DocSection): string {
  const notes: string[] = [];
  editor.state.doc.forEach((node, offset) => {
    if (offset > sec.pos && offset < sec.end && node.type.name === "note") notes.push(node.textContent);
  });
  return notes.join(" ").slice(0, 600);
}

function Cover({
  build,
  onChange,
  loadOptions,
}: {
  build: BuildDoc;
  onChange: (cover: BuildDoc["cover"]) => void;
  loadOptions: (field: "title" | "subtitle", current: string) => Promise<string[]>;
}) {
  const c = build.cover;
  const set = (patch: Partial<BuildDoc["cover"]>) => onChange({ ...c, ...patch });
  return (
    <div className="mb-10 border-b border-line pb-8">
      <p className="eyebrow">{formatById(build.format).deliverable}</p>
      <textarea
        value={c.title}
        onChange={(e) => set({ title: e.target.value.replace(/\n/g, "") })}
        rows={1}
        placeholder="Title"
        aria-label="Title"
        className="display mt-3 field-sizing-content w-full resize-none bg-transparent text-[38px] leading-[1] outline-none placeholder:text-faint focus-visible:outline-none sm:text-[46px]"
      />
      <Options label="Title ideas" current={c.title} load={() => loadOptions("title", c.title)} onPick={(title) => set({ title })} className="mt-2" />
      <textarea
        value={c.subtitle}
        onChange={(e) => set({ subtitle: e.target.value.replace(/\n/g, "") })}
        rows={1}
        placeholder="Subtitle: the result, in one line"
        aria-label="Subtitle"
        className="mt-3 field-sizing-content w-full resize-none bg-transparent text-[18px] leading-7 text-ink-soft outline-none placeholder:text-faint focus-visible:outline-none"
      />
      <Options label="Subtitle ideas" current={c.subtitle} load={() => loadOptions("subtitle", c.subtitle)} onPick={(subtitle) => set({ subtitle })} className="mt-2" />
      <input
        value={c.author}
        onChange={(e) => set({ author: e.target.value })}
        placeholder="Your name"
        aria-label="Author"
        className="mt-4 w-full bg-transparent text-[14px] font-semibold outline-none placeholder:text-faint focus-visible:outline-none"
      />
    </div>
  );
}

/** The menus that float in the text: AI edits on a selection, help on an empty line. */
function Menus({ editor, run, onAsk }: { editor: Editor; run: (a: AssistAction) => void; onAsk: () => void }) {
  // The menus follow the page as it scrolls, so they need the scroll container once it exists.
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  useEffect(() => setScroller(document.getElementById("build-scroll")), []);
  if (!scroller) return null;
  return (
    <>
      <BubbleMenu
        editor={editor}
        options={{ placement: "top-start", offset: 8, strategy: "fixed", flip: true, shift: { padding: 8 }, scrollTarget: scroller }}
        appendTo={() => document.body}
        shouldShow={({ editor: ed, state }) => {
          const { from, to, empty } = state.selection;
          return !empty && to - from > 1 && ed.isEditable && !ed.isActive("table") && state.doc.textBetween(from, to).trim().length > 2;
        }}
        className="z-50 flex max-w-[92vw] items-center overflow-x-auto bg-ink p-1 text-white shadow-menu"
      >
        <Sparkles className="mx-1.5 size-3.5 shrink-0 text-white/60" strokeWidth={2.25} />
        {SELECTION_ACTIONS.map((a) => (
          <button key={a.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => run(a.id)} className="h-7 shrink-0 px-2 text-[12px] font-semibold hover:bg-white/15">
            {a.label}
          </button>
        ))}
        <span className="mx-1 h-4 w-px shrink-0 bg-white/20" />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onAsk} className="h-7 shrink-0 px-2 text-[12px] font-semibold hover:bg-white/15">
          Ask…
        </button>
      </BubbleMenu>
      <BubbleMenu
        editor={editor}
        pluginKey="tableMenu"
        options={{ placement: "top-start", offset: 8, strategy: "fixed", flip: true, shift: { padding: 8 }, scrollTarget: scroller }}
        appendTo={() => document.body}
        getReferencedVirtualElement={() => {
          // Anchor to the whole table, not the cursor.
          const { $from } = editor.state.selection;
          for (let d = $from.depth; d > 0; d--) {
            if ($from.node(d).type.name === "table") {
              const dom = editor.view.nodeDOM($from.before(d));
              if (dom instanceof HTMLElement) return { getBoundingClientRect: () => dom.getBoundingClientRect(), getClientRects: () => dom.getClientRects() };
            }
          }
          return null;
        }}
        shouldShow={({ editor: ed }) => ed.isEditable && ed.isActive("table")}
        className="z-50 flex max-w-[92vw] items-center overflow-x-auto bg-ink p-1 text-white shadow-menu"
      >
        {(
          [
            ["+ Row", () => editor.chain().focus().addRowAfter().run()],
            ["+ Column", () => editor.chain().focus().addColumnAfter().run()],
            ["− Row", () => editor.chain().focus().deleteRow().run()],
            ["− Column", () => editor.chain().focus().deleteColumn().run()],
          ] as const
        ).map(([t, fn]) => (
          <button key={t} type="button" onMouseDown={(e) => e.preventDefault()} onClick={fn} className="h-7 shrink-0 px-2 text-[12px] font-semibold hover:bg-white/15">
            {t}
          </button>
        ))}
        <span className="mx-1 h-4 w-px shrink-0 bg-white/20" />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().deleteTable().run()}
          className="h-7 shrink-0 px-2 text-[12px] font-semibold text-[#ff8a9b] hover:bg-white/15"
        >
          Delete table
        </button>
      </BubbleMenu>
      <FloatingMenu
        editor={editor}
        options={{ placement: "right-start", offset: 8, strategy: "fixed", scrollTarget: scroller }}
        appendTo={() => document.body}
        shouldShow={({ editor: ed, state }) => {
          const { $from, empty } = state.selection;
          const node = $from.parent;
          if (!empty || node.type.name !== "paragraph" || node.content.size > 0 || !ed.isFocused) return false;
          for (let d = $from.depth; d > 0; d--) if (["note", "table", "listItem", "taskItem"].includes($from.node(d).type.name)) return false;
          return true;
        }}
        className="z-50 hidden items-center gap-1 sm:flex"
      >
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => run("continue")} className="inline-flex h-7 items-center gap-1 bg-white px-2 text-[12px] font-semibold text-muted shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink">
          <Sparkles className="size-3" strokeWidth={2.5} /> Continue
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => run("questions")} className="inline-flex h-7 items-center gap-1 bg-white px-2 text-[12px] font-semibold text-muted shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink">
          Ask me questions
        </button>
      </FloatingMenu>
    </>
  );
}
