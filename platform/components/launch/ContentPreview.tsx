"use client";

/**
 * Launch content shown the way it will look where it's posted: an Instagram post, a reel storyboard
 * and an X post for each post; a story frame; a message bubble for DMs. The [ADD: ...] gaps are
 * inline fields, so filling them is the main thing on screen. Nothing is sent from here: each card
 * copies the text or opens the platform with it filled in where the platform allows that.
 */
import { Check, Copy, ExternalLink, MessageCircle, Send } from "lucide-react";
import { useState } from "react";
import { BrandLogo } from "@/components/people/BrandLogo";
import type { LaunchTask } from "@/lib/launch/plan";

type Who = { name: string; handle: string };

const GAP = /(\[ADD:[^\]]*\])/g;
const hasGaps = (t: string) => /\[ADD:/.test(t);

// ---------- the text format the writer uses for posts ----------

const HEADS = { instagram: "Instagram caption:", reel: "Reel / TikTok script:", x: "X post:" } as const;
type PostParts = { instagram: string; reel: string; x: string };

export function splitPost(copy: string): PostParts | null {
  const at = (h: string) => copy.indexOf(h);
  const [a, b, c] = [at(HEADS.instagram), at(HEADS.reel), at(HEADS.x)];
  if (a < 0 || b < 0 || c < 0 || !(a < b && b < c)) return null;
  return {
    instagram: copy.slice(a + HEADS.instagram.length, b).trim(),
    reel: copy.slice(b + HEADS.reel.length, c).trim(),
    x: copy.slice(c + HEADS.x.length).trim(),
  };
}

const joinPost = (p: PostParts) => `${HEADS.instagram}\n${p.instagram}\n\n${HEADS.reel}\n${p.reel}\n\n${HEADS.x}\n${p.x}`;

function splitReel(script: string) {
  const grab = (label: string) => script.match(new RegExp(`${label}[^:]*:\\s*([\\s\\S]*?)(?=\\n(?:Hook|Middle|End)[^:]*:|$)`, "i"))?.[1].trim() ?? "";
  const middle = grab("Middle")
    .split("\n")
    .map((l) => l.replace(/^[-•\d.)\s]+/, "").trim())
    .filter(Boolean);
  return { hook: grab("Hook"), middle, end: grab("End") };
}

function splitStory(copy: string) {
  const m = copy.match(/\n?Sticker:\s*(.+)\s*$/i);
  return { text: (m ? copy.slice(0, m.index) : copy).trim(), sticker: m?.[1].trim() ?? null };
}

// ---------- gaps as fields ----------

/** Text with each [ADD: hint] as an inline field; filling one writes it back into the text. */
function Fill({ text, onChange, className }: { text: string; onChange: (t: string) => void; className?: string }) {
  const parts = text.split(GAP);
  return (
    <span className={`whitespace-pre-wrap ${className ?? ""}`}>
      {parts.map((p, i) =>
        p.startsWith("[ADD:") ? (
          <GapField
            key={`${i}-${p}`}
            hint={p.slice(5, -1).trim()}
            onFill={(v) => onChange(parts.map((q, j) => (j === i ? v : q)).join(""))}
          />
        ) : (
          p
        ),
      )}
    </span>
  );
}

function GapField({ hint, onFill }: { hint: string; onFill: (v: string) => void }) {
  const [v, setV] = useState("");
  const commit = () => v.trim() && onFill(v.trim());
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
      }}
      placeholder={hint}
      aria-label={hint}
      size={Math.max(12, Math.min(48, hint.length))}
      className="mx-0.5 inline-block max-w-full border-b-[1.5px] border-dashed border-danger bg-danger/5 px-1 text-[0.95em] text-ink outline-none placeholder:text-danger/70 focus:border-solid focus:bg-white"
    />
  );
}

// ---------- actions ----------

function useCopy() {
  const [done, setDone] = useState(false);
  return {
    done,
    copy: async (t: string) => {
      await navigator.clipboard.writeText(t);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    },
  };
}

function Actions({ text, open }: { text: string; open?: { label: string; href: string; icon: React.ReactNode }[] }) {
  const c = useCopy();
  const blocked = hasGaps(text);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2.5">
      <button type="button" onClick={() => c.copy(text)} className="btn btn-secondary btn-sm">
        {c.done ? <Check className="size-3.5" strokeWidth={2.5} /> : <Copy className="size-3.5" strokeWidth={2.25} />}
        {c.done ? "Copied" : "Copy"}
      </button>
      {open?.map((o) => (
        <a
          key={o.label}
          href={blocked ? undefined : o.href}
          target="_blank"
          rel="noreferrer"
          aria-disabled={blocked}
          onClick={() => !blocked && navigator.clipboard.writeText(text).catch(() => {})}
          className={`btn btn-primary btn-sm ${blocked ? "pointer-events-none opacity-35" : ""}`}
        >
          {o.icon} {o.label}
        </a>
      ))}
      {blocked && <span className="text-[12px] text-danger">Fill the red fields first</span>}
    </div>
  );
}

// ---------- cards ----------

function Avatar({ who, size = 28 }: { who: Who; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-ink font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {who.name.charAt(0).toUpperCase() || "Y"}
    </span>
  );
}

function Card({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col bg-white shadow-[inset_0_0_0_1px_var(--color-line)]">
      <p className="eyebrow flex items-center gap-1.5 px-3 pt-3 text-[10px]">
        {icon} {title}
      </p>
      {children}
    </div>
  );
}

function InstagramCard({ text, hook, who, onChange }: { text: string; hook: string; who: Who; onChange: (t: string) => void }) {
  return (
    <Card title="Instagram post" icon={<BrandLogo platform="instagram" size={12} />}>
      <div className="mt-2 flex items-center gap-2 px-3">
        <Avatar who={who} size={24} />
        <span className="text-[12px] font-semibold">{who.handle}</span>
      </div>
      <div className="mx-3 mt-2 grid aspect-square place-items-center bg-ink p-5 text-center">
        <p className="display text-[19px] leading-tight text-white">{hook.replace(GAP, "…") || "Your first line"}</p>
      </div>
      <p className="flex-1 px-3 py-3 text-[13px] leading-5">
        <span className="font-semibold">{who.handle}</span> <Fill text={text} onChange={onChange} />
      </p>
      <Actions text={text} open={[{ label: "Open Instagram", href: "https://www.instagram.com/", icon: <ExternalLink className="size-3.5" /> }]} />
    </Card>
  );
}

function ReelCard({ text, onChange }: { text: string; onChange: (t: string) => void }) {
  const r = splitReel(text);
  const parsed = r.hook || r.middle.length || r.end;
  return (
    <Card title="Reel / TikTok" icon={<BrandLogo platform="tiktok" size={12} />}>
      {parsed ? (
        <ol className="flex-1 space-y-2 px-3 py-3">
          <Beat label="0-3s · Hook" strong text={r.hook} onChange={(t) => onChange(text.replace(r.hook, t))} />
          {r.middle.map((m, i) => (
            <Beat key={i} label={`Beat ${i + 1}`} text={m} onChange={(t) => onChange(text.replace(m, t))} />
          ))}
          <Beat label="End" text={r.end} onChange={(t) => onChange(text.replace(r.end, t))} />
        </ol>
      ) : (
        <p className="flex-1 px-3 py-3 text-[13px] leading-5">
          <Fill text={text} onChange={onChange} />
        </p>
      )}
      <Actions text={text} open={[{ label: "Open TikTok", href: "https://www.tiktok.com/upload", icon: <ExternalLink className="size-3.5" /> }]} />
    </Card>
  );
}

function Beat({ label, text, strong, onChange }: { label: string; text: string; strong?: boolean; onChange: (t: string) => void }) {
  if (!text) return null;
  return (
    <li className={`px-2.5 py-2 ${strong ? "bg-ink text-white" : "bg-sidebar"}`}>
      <p className={`font-mono text-[10px] tracking-[0.08em] uppercase ${strong ? "text-white/60" : "text-muted"}`}>{label}</p>
      <p className={`mt-0.5 text-[13px] leading-5 ${strong ? "font-semibold" : ""}`}>
        <Fill text={text} onChange={onChange} />
      </p>
    </li>
  );
}

function XCard({ text, who, onChange }: { text: string; who: Who; onChange: (t: string) => void }) {
  const over = text.length > 280;
  return (
    <Card title="X post" icon={<BrandLogo platform="x" size={12} />}>
      <div className="flex flex-1 gap-2.5 px-3 py-3">
        <Avatar who={who} />
        <div className="min-w-0">
          <p className="text-[13px]">
            <span className="font-bold">{who.name}</span> <span className="text-muted">@{who.handle}</span>
          </p>
          <p className="mt-1 text-[13px] leading-5">
            <Fill text={text} onChange={onChange} />
          </p>
          <p className={`mt-2 font-mono text-[11px] ${over ? "text-danger" : "text-faint"}`}>{text.length}/280</p>
        </div>
      </div>
      <Actions
        text={text}
        open={[
          { label: "Post on X", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}`, icon: <Send className="size-3.5" /> },
          { label: "LinkedIn", href: `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`, icon: <ExternalLink className="size-3.5" /> },
        ]}
      />
    </Card>
  );
}

function StoryCard({ copy, who, onChange }: { copy: string; who: Who; onChange: (t: string) => void }) {
  const s = splitStory(copy);
  const set = (text: string, sticker = s.sticker) => onChange(sticker ? `${text}\nSticker: ${sticker}` : text);
  return (
    <div className="flex flex-wrap gap-4 px-4 py-4">
      <div className="relative flex aspect-[9/16] w-[200px] shrink-0 flex-col justify-center bg-ink px-4 text-white">
        <div className="absolute top-3 left-3 flex items-center gap-1.5">
          <Avatar who={who} size={20} />
          <span className="text-[11px] font-semibold">{who.handle}</span>
        </div>
        <p className="text-[15px] leading-6 font-semibold">{s.text.replace(GAP, "…")}</p>
        {s.sticker && <p className="mt-4 rounded-md bg-white px-2.5 py-2 text-center text-[11px] font-semibold text-ink">{s.sticker}</p>}
      </div>
      <div className="min-w-[220px] flex-1">
        <p className="eyebrow text-[10px]">Text on the story</p>
        <p className="mt-1 text-[14px] leading-6">
          <Fill text={s.text} onChange={(t) => set(t)} />
        </p>
        {s.sticker && (
          <>
            <p className="eyebrow mt-3 text-[10px]">Sticker</p>
            <p className="mt-1 text-[14px]">{s.sticker}</p>
          </>
        )}
        <div className="-mx-3 mt-3">
          <Actions text={s.text} open={[{ label: "Open Instagram", href: "https://www.instagram.com/", icon: <ExternalLink className="size-3.5" /> }]} />
        </div>
      </div>
    </div>
  );
}

function MessageCard({ copy, onChange }: { copy: string; onChange: (t: string) => void }) {
  return (
    <div className="px-4 py-4">
      <div className="ml-auto max-w-[520px] rounded-2xl rounded-br-sm bg-ink px-4 py-3 text-[14px] leading-6 text-white [&_input]:bg-white/10 [&_input]:text-white [&_input]:placeholder:text-white/60">
        <Fill text={copy} onChange={onChange} />
      </div>
      <div className="-mx-3 mt-3">
        <Actions
          text={copy}
          open={[
            { label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(copy)}`, icon: <MessageCircle className="size-3.5" /> },
            { label: "Text", href: `sms:?&body=${encodeURIComponent(copy)}`, icon: <Send className="size-3.5" /> },
          ]}
        />
      </div>
      {copy.includes("[name]") && <p className="text-[12px] text-muted">Swap [name] for each person as you send it.</p>}
    </div>
  );
}

/** The preview for one launch task. `onChange` writes the task's copy back. */
export function ContentPreview({ task, who, onChange }: { task: LaunchTask; who: Who; onChange: (copy: string) => void }) {
  if (task.kind === "post") {
    const parts = splitPost(task.copy);
    if (!parts) {
      return (
        <div className="grid gap-3 p-3 sm:grid-cols-2">
          <InstagramCard text={task.copy} hook={task.copy.split("\n")[0]} who={who} onChange={onChange} />
          <XCard text={task.copy} who={who} onChange={onChange} />
        </div>
      );
    }
    const set = (k: keyof PostParts) => (t: string) => onChange(joinPost({ ...parts, [k]: t }));
    return (
      <div className="grid gap-3 p-3 lg:grid-cols-3">
        <InstagramCard text={parts.instagram} hook={splitReel(parts.reel).hook || parts.instagram.split("\n")[0]} who={who} onChange={set("instagram")} />
        <ReelCard text={parts.reel} onChange={set("reel")} />
        <XCard text={parts.x} who={who} onChange={set("x")} />
      </div>
    );
  }
  if (task.kind === "story") return <StoryCard copy={task.copy} who={who} onChange={onChange} />;
  return <MessageCard copy={task.copy} onChange={onChange} />;
}
