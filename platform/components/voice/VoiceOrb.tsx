"use client";

/**
 * The FirstDollar voice coin: a silver coin struck with the $ from the 1$t mark. It tosses in with
 * a spin when voice mode opens, flips now and then while idle, spins while connecting or thinking,
 * and tilts and swells with the voice while listening or speaking.
 *
 * Built from CSS 3D (two faces plus stacked edge discs), driven by one rAF loop that writes the
 * transform straight to the DOM. Levels are read inside that loop (pass getters), never through
 * React state, so the page doesn't re-render at 60 fps.
 */
import { MicOff } from "lucide-react";
import { type KeyboardEvent, type Ref, useEffect, useRef, useState } from "react";

export type OrbState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "muted" | "error";
type Level = number | (() => number);

const LABEL: Record<OrbState, string> = {
  idle: "FirstDollar voice, tap to start",
  connecting: "Connecting to FirstDollar",
  listening: "FirstDollar is listening",
  thinking: "FirstDollar is thinking",
  speaking: "FirstDollar is speaking, tap to interrupt",
  muted: "Listening paused, tap to resume",
  error: "Disconnected, tap to reconnect",
};

const DIM: Record<OrbState, number> = {
  idle: 0.9,
  connecting: 0.92,
  listening: 1,
  thinking: 0.95,
  speaking: 1,
  muted: 0.55,
  error: 0.5,
};

const read = (l: Level | undefined) => {
  const v = typeof l === "function" ? l() : (l ?? 0);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
};

const INTRO_MS = 1300;
const FLIP_EVERY = 6; // seconds between idle flips
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const easeBack = (p: number) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;

/** The $ from the 1$t mark: a chamfered S with a black top stem and a grey tail. */
function Dollar({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 128" className={className} aria-hidden>
      <path
        d="M84 22 L34 22 L22 34 L22 46 L34 58 L66 70 L78 82 L78 94 L66 106 L16 106"
        fill="none"
        stroke="#2c2c2e"
        strokeWidth={24}
        strokeLinejoin="bevel"
      />
      <path d="M42 8 L58 0 L58 34 L42 34 Z" fill="#0b0b0c" />
      <path d="M42 94 L58 94 L58 120 L42 128 Z" fill="#2c2c2e" />
    </svg>
  );
}

function Face({ size, back, glare }: { size: number; back?: boolean; glare?: Ref<HTMLDivElement> }) {
  const ring = Math.max(1, size * 0.045);
  return (
    <div
      className="absolute inset-0 overflow-hidden rounded-full"
      style={{
        transform: `${back ? "rotateY(180deg) " : ""}translateZ(${size * 0.04}px)`,
        backfaceVisibility: "hidden",
        background:
          "radial-gradient(circle at 32% 26%, rgba(255,255,255,0.95), rgba(255,255,255,0) 46%), conic-gradient(from 20deg, #f3f3f5, #c3c3c9, #fbfbfc, #b4b4bb, #ededf0, #c0c0c6, #f3f3f5)",
        boxShadow: `inset 0 0 0 ${ring * 0.4}px #8e8e95, inset 0 0 0 ${ring}px #e4e4e8, inset 0 0 0 ${ring * 1.3}px #a3a3aa`,
      }}
    >
      {/* Raised field inside the rim. */}
      <div
        className="absolute rounded-full"
        style={{
          inset: "11%",
          background: "radial-gradient(circle at 40% 30%, #fafafb, #dcdce0 60%, #c6c6cc)",
          boxShadow: "inset 0 2px 3px rgba(255,255,255,0.9), inset 0 -3px 6px rgba(0,0,0,0.14)",
        }}
      />
      <Dollar className="absolute top-1/2 left-1/2 h-[62%] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_1px_0_rgba(255,255,255,0.8)]" />
      {/* A band of light that slides across as the coin turns. */}
      <div
        ref={glare}
        className="absolute inset-0 rounded-full mix-blend-soft-light"
        style={{
          background: "linear-gradient(105deg, transparent 35%, rgba(255,255,255,0.95) 50%, transparent 65%)",
          backgroundSize: "300% 100%",
          backgroundPosition: "50% 0",
        }}
      />
    </div>
  );
}

export function VoiceOrb({
  state,
  inputLevel,
  outputLevel,
  size = 160,
  onTap,
  className,
  decorative = false,
}: {
  state: OrbState;
  inputLevel?: Level;
  outputLevel?: Level;
  /** Diameter of the coin in CSS px. The box is a little larger so the coin can swell and hop. */
  size?: number;
  onTap?: () => void;
  className?: string;
  /** Small indicator use: no button semantics, no toss-in. */
  decorative?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const coin = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const glareFront = useRef<HTMLDivElement>(null);
  const glareBack = useRef<HTMLDivElement>(null);
  const live = useRef({ state, inputLevel, outputLevel });
  live.current = { state, inputLevel, outputLevel };
  const box = Math.round(size * 1.35);
  const thick = size * 0.08;
  const layers = Math.max(3, Math.min(16, Math.round(thick)));
  const [reduce] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const el = coin.current;
    if (!el) return;

    const apply = (rotY: number, rotX: number, scale: number, lift: number, dim: number) => {
      el.style.transform = `translateY(${-lift}px) rotateX(${rotX}deg) rotateY(${rotY}deg) scale(${scale})`;
      // Dim the wrapper, not the coin: opacity on a preserve-3d element flattens it.
      if (root.current) root.current.style.opacity = String(dim);
      // The light band follows the turn; the floor shadow narrows edge-on and fades as it hops.
      const turn = ((((rotY % 360) + 360) % 360) / 360) * 100;
      for (const g of [glareFront.current, glareBack.current]) if (g) g.style.backgroundPosition = `${100 - turn}% 0`;
      const s = shadow.current;
      if (s) {
        const face = Math.abs(Math.cos((rotY * Math.PI) / 180));
        s.style.transform = `scaleX(${(0.55 + 0.45 * face) * scale})`;
        s.style.opacity = String(Math.max(0, 0.9 - lift / (size * 0.4)) * dim);
      }
    };

    if (reduce) {
      apply(0, 0, 1, 0, DIM[live.current.state]);
      return;
    }

    let raf = 0;
    let last = performance.now();
    const born = last;
    let rot = 0; // current turn, degrees
    let vel = 0; // spring velocity
    let base = 0; // resting turn (a multiple of 360)
    let flipAt = born / 1000 + FLIP_EVERY;
    let lvl = 0;
    let scale = 1;
    let prev: OrbState = live.current.state;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sec = now / 1000;
      const { state: st, inputLevel: inp, outputLevel: out } = live.current;
      const target = st === "listening" ? read(inp) : st === "speaking" ? read(out) : 0;
      lvl += (Math.min(1, target * 2.2) - lvl) * 0.15;

      // Toss-in: three turns that slow to a stop, a hop, and a small overshoot on the scale.
      const p = decorative ? 1 : Math.min(1, (now - born) / INTRO_MS);
      if (p < 1) {
        const e = easeOut(p);
        rot = -1080 * (1 - e);
        apply(rot, 8 * (1 - e), 0.45 + 0.55 * easeBack(p), Math.sin(Math.PI * p) * size * 0.22, Math.min(1, p * 5));
        raf = requestAnimationFrame(frame);
        return;
      }

      const spinning = st === "connecting" || st === "thinking";
      if (spinning) {
        rot += dt * (st === "connecting" ? 300 : 180);
        vel = 0;
      } else {
        // Leaving a spin: settle on the next face-up turn, not back through the spin.
        if (prev === "connecting" || prev === "thinking") base = Math.ceil(rot / 360) * 360;
        if (st === "idle" && sec > flipAt) {
          base += 360;
          flipAt = sec + FLIP_EVERY;
        }
        let sway = 0;
        if (st === "idle") sway = 14 * Math.sin(sec * 0.9);
        else if (st === "listening") sway = 8 * Math.sin(sec * 1.3) + lvl * 22 * Math.sin(sec * 6);
        else if (st === "speaking") sway = 6 * Math.sin(sec * 1.1) + lvl * 16 * Math.sin(sec * 9);
        // Slightly underdamped spring: flips land with a little wobble.
        vel += ((base + sway - rot) * 70 - vel * 12) * dt;
        rot += vel * dt;
      }
      prev = st;

      const wantScale =
        st === "listening" ? 1 + lvl * 0.14 : st === "speaking" ? 1.03 + lvl * 0.16 : st === "muted" || st === "error" ? 0.94 : 1;
      scale += (wantScale - scale) * 0.2;
      const rotX = st === "speaking" ? lvl * 10 * Math.sin(sec * 7) : st === "idle" ? 4 * Math.sin(sec * 0.7) : 0;
      apply(rot, rotX, scale, 0, DIM[st]);
      raf = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : startLoop());
    startLoop();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Redraw the still coin when the state changes under reduced motion.
  }, [size, decorative, reduce, reduce ? state : null]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      onTap?.();
    }
  };

  return (
    <div
      ref={root}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "button", tabIndex: 0, "aria-label": LABEL[state], onClick: onTap, onKeyDown: onKey })}
      className={`relative grid shrink-0 place-items-center rounded-full select-none outline-none ${decorative ? "" : "cursor-pointer focus-visible:ring-1 focus-visible:ring-ink/25"} ${className ?? ""}`}
      style={{ width: box, height: box, perspective: size * 4 }}
    >
      {!decorative && (
        <div
          ref={shadow}
          className="absolute left-1/2 rounded-[50%]"
          style={{
            width: size * 0.8,
            height: size * 0.12,
            marginLeft: -size * 0.4,
            bottom: (box - size) / 2 - size * 0.1,
            background: "radial-gradient(closest-side, rgba(0,0,0,0.22), rgba(0,0,0,0))",
          }}
        />
      )}
      <div ref={coin} className="relative" style={{ width: size, height: size, transformStyle: "preserve-3d" }}>
        {/* The edge: stacked discs between the faces, so the coin has thickness when it turns. */}
        {Array.from({ length: layers }, (_, i) => (
          <div
            key={i}
            className="absolute inset-0 rounded-full"
            style={{
              transform: `translateZ(${-thick / 2 + (thick * i) / (layers - 1)}px)`,
              background: i % 2 ? "#9a9aa1" : "#b3b3b9",
            }}
          />
        ))}
        <Face size={size} glare={glareFront} />
        <Face size={size} back glare={glareBack} />
      </div>
      {state === "muted" && !decorative && (
        <span className="absolute grid size-8 place-items-center rounded-full bg-ink text-white" style={{ right: box * 0.2, bottom: box * 0.2 }}>
          <MicOff className="size-4" strokeWidth={2.25} />
        </span>
      )}
    </div>
  );
}
