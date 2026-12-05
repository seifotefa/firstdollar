import { Paperclip } from "lucide-react";
import type { ReactNode } from "react";
import type { ChatMessage } from "@/lib/profile/store";

/** Renders **bold** spans and blank-line paragraphs. Enough for scripted and LLM replies. */
function rich(content: string): ReactNode[] {
  return content.split(/\n{2,}/).map((para, p) => (
    <p key={p} className={p > 0 ? "mt-3" : undefined}>
      {para.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-medium">
            {part.slice(2, -2)}
          </strong>
        ) : (
          part
        ),
      )}
    </p>
  ));
}

export function Message({ message }: { message: ChatMessage }) {
  if (message.role === "user") {
    return (
      <div className="flex animate-rise flex-col items-end gap-1.5">
        <div className="max-w-[80%] rounded-xl bg-bubble px-3.5 py-2 text-[14px] leading-6 whitespace-pre-wrap text-bubble-ink">
          {message.content}
        </div>
        {message.attachments?.map((name) => (
          <span
            key={name}
            className="inline-flex h-6 items-center gap-1.5 rounded-md bg-white px-2 text-[12px] text-muted shadow-border"
          >
            <Paperclip className="size-3" strokeWidth={1.8} />
            {name}
          </span>
        ))}
      </div>
    );
  }
  return <div className="max-w-[92%] animate-rise text-[15px] leading-7 text-ink">{rich(message.content)}</div>;
}

export function Typing() {
  return (
    <div className="flex h-6 items-center gap-1" aria-label="First Dollar is typing">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 animate-blink rounded-full bg-faint"
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </div>
  );
}
