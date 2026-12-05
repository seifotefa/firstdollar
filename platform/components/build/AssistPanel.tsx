"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { ArrowDown, ArrowUp, Check, CornerDownLeft, Loader2, MessageCircleQuestion, Plus, ScanSearch, Sparkles, X } from "lucide-react";
import type { AssistAction, AssistRequest } from "@/lib/build/assist";
import type { HoursPlan } from "@/lib/build/context";
import { hours } from "@/lib/model/format";
import { findText, jumpTo, sections } from "./doc";
import { Options } from "./Options";

export type Suggestion = {
  id: number;
  label: string;
  /** One version, or two to choose from. */
  versions: string[];
  target: { kind: "replace"; from: number; to: number; original: string } | { kind: "insert"; at: number };
  request: AssistRequest;
};

export type AssistState = {
  busy?: string;
  error?: string;
  suggestion?: Suggestion;
  questions?: { section: string; items: { q: string; a: string }[] };
  notes?: { section: string; items: { quote?: string; note: string }[] };
};

type Props = {
  editor: Editor;
  state: AssistState;
  setState: Dispatch<SetStateAction<AssistState>>;
  run: (action: AssistAction, extra?: Partial<AssistRequest>) => void;
  accept: (mode: "replace" | "insert", html: string) => void;
  section: string | null;
  sectionPos: number;
  loadOptions: (field: "heading", current: string) => Promise<string[]>;
  renameHeading: (pos: number, text: string) => void;
  hasSelection: boolean;
  /** Bumps when the creator picks "Ask…" on a selection. */
  askFocus: number;
  plan: HoursPlan | null;
  budget: number | null;
};

export function AssistPanel(props: Props) {
  const [tab, setTab] = useState<"assist" | "outline">("assist");
  useEffect(() => {
    if (props.askFocus || props.state.busy) setTab("assist");
  }, [props.askFocus, props.state.busy]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 border-b border-line" role="tablist">
        {(
          [
            ["assist", "Assistant"],
            ["outline", "Outline"],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`eyebrow h-11 flex-1 ${tab === id ? "text-ink shadow-[inset_0_-2px_0_var(--color-ink)]" : "hover:text-ink"}`}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{tab === "assist" ? <Assistant {...props} /> : <Outline {...props} />}</div>
    </div>
  );
}

function Assistant({ editor, state, setState, run, accept, section, sectionPos, loadOptions, renameHeading, hasSelection, askFocus }: Props) {
  const [instruction, setInstruction] = useState("");
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [picked, setPicked] = useState(0);
  const ask = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (askFocus) ask.current?.focus();
  }, [askFocus]);
  const busy = Boolean(state.busy);
  const sug = state.suggestion;
  const q = state.questions;
  // A new suggestion starts on its first version.
  if (sug && pickedId !== sug.id) {
    setPickedId(sug.id);
    setPicked(0);
  }
  const chosen = sug ? (sug.versions[picked] ?? sug.versions[0]) : "";

  return (
    <div className="px-4 pt-4 pb-6">
      <p className="eyebrow">Working on</p>
      <p className="mt-1 truncate text-[15px] font-bold">{section || "Start of the document"}</p>
      {section !== null && sectionPos >= 0 && (
        <Options key={sectionPos} label="Heading ideas" current={section} load={() => loadOptions("heading", section)} onPick={(t) => renameHeading(sectionPos, t)} className="mt-2" />
      )}

      {state.busy && (
        <div className="mt-4 flex items-center gap-2 bg-hover px-3 py-2.5 text-[13px] font-semibold">
          <Loader2 className="size-3.5 animate-spin" strokeWidth={2.5} /> {state.busy}…
        </div>
      )}
      {state.error && (
        <div className="mt-4 flex items-start justify-between gap-2 px-3 py-2.5 text-[13px] text-danger shadow-[inset_0_0_0_1px_var(--color-danger)]">
          {state.error}
          <button type="button" onClick={() => setState((s) => ({ ...s, error: undefined }))} aria-label="Dismiss">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {sug && (
        <div key={sug.id} className="mt-4 animate-rise shadow-frame">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <span className="eyebrow text-ink">
              <Sparkles className="mr-1 inline size-3" strokeWidth={2.5} /> {sug.label}
            </span>
            <button type="button" onClick={() => setState((s) => ({ ...s, suggestion: undefined }))} aria-label="Discard" className="text-faint hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
          {sug.target.kind === "replace" && (
            <p className="line-clamp-3 border-b border-line bg-sidebar px-3 py-2 text-[12px] leading-5 text-faint line-through">{sug.target.original}</p>
          )}
          {sug.versions.length > 1 && (
            <div className="flex border-b border-line" role="tablist">
              {sug.versions.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={picked === i}
                  onClick={() => setPicked(i)}
                  className={`eyebrow h-9 flex-1 px-1 text-[10px] whitespace-nowrap ${picked === i ? "text-ink shadow-[inset_0_-2px_0_var(--color-ink)]" : "hover:text-ink"}`}
                >
                  Suggestion {i + 1}
                </button>
              ))}
              <button
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => {
                  setState((s) => ({ ...s, suggestion: undefined }));
                  editor.chain().focus().run();
                }}
                className="eyebrow h-9 flex-1 px-1 text-[10px] whitespace-nowrap hover:text-ink"
                title="Close this and keep writing yourself"
              >
                Write your own
              </button>
            </div>
          )}
          <div className="doc doc-preview max-h-[340px] overflow-y-auto px-3 py-2" dangerouslySetInnerHTML={{ __html: highlightGaps(chosen) }} />
          <div className="flex flex-wrap gap-2 border-t border-line px-3 py-2.5">
            {sug.target.kind === "replace" && (
              <button type="button" onClick={() => accept("replace", chosen)} className="btn btn-primary btn-sm">
                <Check className="size-3.5" strokeWidth={2.5} /> Replace
              </button>
            )}
            <button type="button" onClick={() => accept("insert", chosen)} className={`btn btn-sm ${sug.target.kind === "replace" ? "btn-secondary" : "btn-primary"}`}>
              <CornerDownLeft className="size-3.5" strokeWidth={2.5} /> {sug.target.kind === "replace" ? "Insert below" : "Insert"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(sug.request.action, { instruction: sug.request.instruction, answers: sug.request.answers })}
              className="btn btn-secondary btn-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {!sug && !q && (
        <div className="mt-5 grid gap-2">
          <Tool icon={<MessageCircleQuestion />} title="Ask me questions" hint="Answer them; the draft is built from your words." disabled={busy} onClick={() => run("questions")} />
          <Tool icon={<ScanSearch />} title="Review this section" hint="A tough editor's notes before a buyer reads it." disabled={busy} onClick={() => run("review")} />
          <Tool icon={<Sparkles />} title="Continue writing" hint="The next paragraph after your cursor, in your voice." disabled={busy} onClick={() => run("continue")} />
        </div>
      )}

      {q && (
        <div className="mt-5 animate-rise">
          <div className="flex items-center justify-between">
            <p className="eyebrow text-ink">Questions for “{q.section}”</p>
            <button type="button" onClick={() => setState((s) => ({ ...s, questions: undefined }))} className="text-faint hover:text-ink" aria-label="Close questions">
              <X className="size-4" />
            </button>
          </div>
          <ol className="mt-3 space-y-4">
            {q.items.map((item, i) => (
              <li key={i}>
                <label className="block text-[13px] leading-5 font-semibold">
                  <span className="mr-1.5 font-mono text-faint">{i + 1}</span>
                  {item.q}
                  <textarea
                    value={item.a}
                    onChange={(e) =>
                      setState((s) => !s.questions ? s : { ...s, questions: { ...s.questions, items: s.questions.items.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)) } })
                    }
                    rows={3}
                    placeholder="Your answer, as you'd say it"
                    className="mt-1.5 field-sizing-content min-h-[68px] w-full resize-none bg-sidebar px-2.5 py-2 text-[13px] font-normal leading-5 outline-none placeholder:text-faint focus:shadow-focus focus-visible:outline-none"
                  />
                </label>
              </li>
            ))}
          </ol>
          <button
            type="button"
            disabled={busy || !q.items.some((x) => x.a.trim())}
            onClick={() => run("draft", { answers: q.items.filter((x) => x.a.trim()) })}
            className="btn btn-primary btn-sm mt-4 w-full"
          >
            <Sparkles className="size-3.5" strokeWidth={2.5} /> Draft the section from my answers
          </button>
        </div>
      )}

      {state.notes && (
        <div className="mt-6 animate-rise">
          <div className="flex items-center justify-between">
            <p className="eyebrow text-ink">Review of “{state.notes.section}”</p>
            <button type="button" onClick={() => setState((s) => ({ ...s, notes: undefined }))} className="text-faint hover:text-ink" aria-label="Close review">
              <X className="size-4" />
            </button>
          </div>
          <ul className="mt-3 space-y-3">
            {state.notes.items.map((n, i) => (
              <li key={i} className="border-l-2 border-ink pl-3 text-[13px] leading-5">
                {n.quote && (
                  <button
                    type="button"
                    onClick={() => {
                      const hit = findText(editor, n.quote!);
                      if (hit) editor.chain().focus().setTextSelection(hit).scrollIntoView().run();
                    }}
                    className="mb-1 block text-left text-muted italic hover:text-ink"
                    title="Show in the document"
                  >
                    “{n.quote}”
                  </button>
                )}
                {n.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6">
        <p className="eyebrow mb-2">{hasSelection ? "Tell it what to do with the selection" : "Tell it what to write here"}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!instruction.trim()) return;
            run("custom", { instruction: instruction.trim() });
          }}
          className="shadow-[inset_0_0_0_1px_var(--color-line)] focus-within:shadow-focus"
        >
          <textarea
            ref={ask}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            rows={2}
            placeholder={hasSelection ? "e.g. turn this into a 5-step checklist" : "e.g. a table of my weekly training split"}
            className="field-sizing-content min-h-[60px] w-full resize-none bg-transparent px-3 py-2.5 text-[13px] leading-5 outline-none placeholder:text-faint focus-visible:outline-none"
          />
          <div className="flex justify-end px-2 pb-2">
            <button type="submit" disabled={busy || !instruction.trim()} className="btn btn-primary btn-sm">
              Go
            </button>
          </div>
        </form>
      </div>

      <p className="mt-6 text-[12px] leading-5 text-faint">
        The assistant only uses what you&apos;ve told First Dollar and what&apos;s on the page. Where it needs a fact from you, it leaves a{" "}
        <span className="gap">[ADD: …]</span> instead of guessing.
      </p>
    </div>
  );
}

function Tool({ icon, title, hint, disabled, onClick }: { icon: React.ReactNode; title: string; hint: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex items-start gap-3 px-3 py-3 text-left shadow-[inset_0_0_0_1px_var(--color-line)] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-ink)] disabled:opacity-40 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[2.25]"
    >
      {icon}
      <span>
        <span className="block text-[14px] font-bold">{title}</span>
        <span className="block text-[12px] leading-5 text-muted">{hint}</span>
      </span>
    </button>
  );
}

function Outline({ editor, plan, budget }: Props) {
  const list = useEditorState({ editor, selector: ({ editor: e }) => sections(e.state.doc) }) ?? [];

  function move(i: number, dir: -1 | 1) {
    const a = list[dir < 0 ? i - 1 : i];
    const b = list[dir < 0 ? i : i + 1];
    if (!a || !b) return;
    const { state } = editor;
    const first = state.doc.slice(a.pos, a.end).content;
    const second = state.doc.slice(b.pos, b.end).content;
    editor.view.dispatch(state.tr.replaceWith(a.pos, b.end, second.append(first)).scrollIntoView());
  }

  function add() {
    const end = editor.state.doc.content.size;
    editor.chain().focus().insertContentAt(end, "<h2></h2>").setTextSelection(end + 1).run();
  }

  return (
    <div className="px-4 pt-4 pb-6">
      <ol>
        {list.map((s, i) => (
          <li key={`${i}-${s.pos}`} className="group border-b border-line">
            <div className="flex items-center gap-2 py-2.5">
              <span className="w-5 font-mono text-[11px] text-faint">{String(i + 1).padStart(2, "0")}</span>
              <button type="button" onClick={() => jumpTo(editor, s.pos)} className="min-w-0 flex-1 truncate text-left text-[14px] font-semibold hover:underline">
                {s.heading || <span className="text-faint">Untitled section</span>}
              </button>
              <span className={`font-mono text-[11px] ${s.words ? "text-muted" : "text-faint"}`}>{s.words ? s.words : "empty"}</span>
              {s.gaps > 0 && <span className="font-mono text-[11px] text-danger">{s.gaps}</span>}
              <span className="flex opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-6 place-items-center text-faint hover:text-ink disabled:invisible">
                  <ArrowUp className="size-3.5" />
                </button>
                <button type="button" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)} className="grid size-6 place-items-center text-faint hover:text-ink disabled:invisible">
                  <ArrowDown className="size-3.5" />
                </button>
              </span>
            </div>
            {s.subheadings.length > 0 && (
              <ul className="-mt-1 pb-2 pl-7">
                {s.subheadings.map((h) => (
                  <li key={h.pos}>
                    <button type="button" onClick={() => jumpTo(editor, h.pos)} className="truncate py-0.5 text-left text-[13px] text-muted hover:text-ink">
                      {h.heading || "Untitled"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <button type="button" onClick={add} className="eyebrow mt-3 inline-flex items-center gap-1.5 hover:text-ink">
        <Plus className="size-3.5" strokeWidth={2.5} /> Add section
      </button>

      {plan && (
        <div className="mt-8">
          <p className="eyebrow">Build plan from the model</p>
          <ul className="mt-2">
            {plan.parts.map((p) => (
              <li key={p.part} className="flex items-baseline justify-between border-b border-line py-2 text-[13px]">
                <span className="capitalize">{p.part.replace(/_/g, " ")}</span>
                <span className="font-mono text-[12px]">
                  {p.ai_cut > 0 && <span className="mr-1.5 text-faint line-through">{hours(p.hours)}</span>}
                  {hours(p.hours_after_ai)}
                </span>
              </li>
            ))}
            <li className="flex items-baseline justify-between py-2 text-[13px] font-bold">
              <span>To make it</span>
              <span className="font-mono text-[12px]">
                {hours(plan.creation_hours)}
                {budget != null && <span className="font-normal text-muted"> of {hours(budget)} this month</span>}
              </span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

const highlightGaps = (html: string) => html.replace(/\[ADD:[^\]]*\]/g, (m) => `<span class="gap">${m}</span>`);
