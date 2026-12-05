"use client";

import { ArrowUp, AudioLines, Paperclip, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Choice } from "@/lib/onboarding/interview";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSend: (value: string) => void;
  choices?: Choice[];
  placeholder?: string;
  disabled?: boolean;
  attachment: string | null;
  onAttach: (name: string | null) => void;
  /** Optional: shows a voice button (waveform) next to send, like ChatGPT. Gets the button for the open animation. */
  onVoice?: (button: HTMLButtonElement) => void;
  /** Hide the attach button (default shown). */
  showAttach?: boolean;
};

export function Composer({
  value,
  onChange,
  onSend,
  choices,
  placeholder,
  disabled,
  attachment,
  onAttach,
  onVoice,
  showAttach = true,
}: Props) {
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value]);

  useEffect(() => {
    if (!disabled && !choices) area.current?.focus();
  }, [disabled, choices]);

  const canSend = !disabled && value.trim().length > 0;

  if (choices) {
    return (
      <div className="flex flex-wrap justify-center gap-2 py-1">
        {choices.map((c) => (
          <button
            key={c.value}
            type="button"
            disabled={disabled}
            onClick={() => onSend(c.value)}
            className="btn btn-secondary"
          >
            {c.label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div>
      {attachment && (
        <div className="mb-2 flex">
          <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-white px-2 text-[12px] text-muted shadow-border">
            <Paperclip className="size-3" strokeWidth={1.8} />
            {attachment}
            <button
              type="button"
              aria-label="Remove attachment"
              onClick={() => onAttach(null)}
              className="hover:text-ink"
            >
              <X className="size-3" strokeWidth={2} />
            </button>
          </span>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSend(value);
        }}
        className="flex items-end gap-1.5 bg-white p-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)] transition-shadow focus-within:shadow-[inset_0_0_0_2px_var(--color-ink),4px_4px_0_var(--color-ink)]"
      >
        {showAttach && (
          <button
            type="button"
            aria-label="Attach résumé"
            onClick={() => file.current?.click()}
            className="grid size-8 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-hover hover:text-ink"
          >
            <Paperclip className="size-4" strokeWidth={1.75} />
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept=".pdf,.doc,.docx,.txt"
          className="hidden"
          onChange={(e) => {
            onAttach(e.target.files?.[0]?.name ?? null);
            e.target.value = "";
          }}
        />
        <textarea
          ref={area}
          rows={1}
          value={value}
          disabled={disabled}
          placeholder={placeholder ?? "Type your answer"}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSend(value);
            }
          }}
          className="max-h-40 min-h-8 flex-1 resize-none bg-transparent py-1.5 text-[14px] leading-5 outline-none placeholder:text-faint focus-visible:shadow-none disabled:opacity-60"
        />
        {onVoice && (
          <button
            type="button"
            aria-label="Talk to FirstDollar"
            title="Voice mode"
            onClick={(e) => onVoice(e.currentTarget)}
            className="grid size-9 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-hover"
          >
            <AudioLines className="size-[18px]" strokeWidth={2} />
          </button>
        )}
        <button
          type="submit"
          aria-label="Send"
          disabled={!canSend}
          className="cut-xs grid size-9 shrink-0 place-items-center bg-ink text-white transition-colors hover:bg-[#2b2b2b] disabled:bg-hover disabled:text-faint"
        >
          <ArrowUp className="size-4" strokeWidth={2} />
        </button>
      </form>
    </div>
  );
}
