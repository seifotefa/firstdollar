"use client";

/**
 * The FirstDollar voice orb: a black-and-white "dollar orb". A soft, cloudy sphere (white at the
 * top, grey at the bottom) with a heavy black $ inside, like the 1$t mark. It swirls slowly and
 * reacts to sound. Canvas 2D, no dependencies.
 *
 * Levels are read inside the animation loop (pass getters), never through React state, so the
 * page doesn't re-render at 60 fps. Brightness is done with alpha, not ctx.filter (iOS Safari
 * has no canvas filters); the palette is already greyscale, so "muted" is just dim and still.
 */
import { MicOff } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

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

const read = (l: Level | undefined) => {
  const v = typeof l === "function" ? l() : (l ?? 0);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
};

// Cloud blobs: orbit radius, size, phase, direction, light (white) or shade (grey).
const BLOBS = [
  { orbit: 0.28, size: 0.62, phase: 0.0, dir: 1, light: true },
  { orbit: 0.36, size: 0.5, phase: 2.1, dir: -0.7, light: false },
  { orbit: 0.22, size: 0.55, phase: 4.0, dir: 0.85, light: true },
  { orbit: 0.42, size: 0.44, phase: 1.2, dir: -1.1, light: false },
  { orbit: 0.3, size: 0.4, phase: 5.2, dir: 1.25, light: true },
  { orbit: 0.16, size: 0.38, phase: 3.3, dir: -0.9, light: false },
];

const SWIRL = (Math.PI * 2) / 9; // one cycle every ~9 s at speed 1

export function VoiceOrb({
  state,
  inputLevel,
  outputLevel,
  size = 160,
  onTap,
  className,
  decorative = false,
  tone = "light",
}: {
  state: OrbState;
  inputLevel?: Level;
  outputLevel?: Level;
  /** Diameter of the sphere in CSS px. The canvas is a little larger so the orb can swell. */
  size?: number;
  onTap?: () => void;
  className?: string;
  /** Small indicator use: no button semantics. */
  decorative?: boolean;
  /** The surface it sits on: "light" (white page, default) deepens the greys and adds a soft shadow. */
  tone?: "light" | "dark";
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ state, inputLevel, outputLevel });
  live.current = { state, inputLevel, outputLevel };
  const light = tone === "light";
  const box = Math.round(size * 1.35);
  const [reduce] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(box * dpr);
    el.height = Math.round(box * dpr);
    const off = document.createElement("canvas");
    off.width = el.width;
    off.height = el.height;
    const o = off.getContext("2d")!;
    const R = (size / 2) * dpr;
    const cx = el.width / 2;
    const cy = el.height / 2;
    // The app's display face (Geist, loaded by next/font) for the $.
    const family = getComputedStyle(document.body).fontFamily || "sans-serif";

    let raf = 0;
    let last = performance.now();
    let swirl = 0; // accumulated swirl angle
    let lvl = 0; // smoothed level
    let breath = 0;

    const draw = (scale: number, squash: number, alpha: number, ink = 0.9, tilt = 0) => {
      o.clearRect(0, 0, off.width, off.height);
      o.save();
      o.translate(cx, cy);
      o.scale(scale * (1 + squash), scale * (1 - squash));

      // Base sphere: lit from the top, grey toward the bottom.
      const base = o.createRadialGradient(0, -R * 0.38, R * 0.08, 0, R * 0.05, R);
      base.addColorStop(0, "#ffffff");
      base.addColorStop(0.5, light ? "#e9e9eb" : "#f0f0f0");
      base.addColorStop(0.82, light ? "#c4c4c9" : "#d3d3d6");
      base.addColorStop(1, light ? "#9e9ea5" : "#b7b7bc");
      o.fillStyle = base;
      o.beginPath();
      o.arc(0, 0, R, 0, Math.PI * 2);
      o.fill();

      // Drifting cloud blobs, kept inside the sphere.
      o.globalCompositeOperation = "source-atop";
      for (const b of BLOBS) {
        const a = swirl * b.dir + b.phase;
        const x = Math.cos(a) * R * b.orbit;
        const y = Math.sin(a * 0.9) * R * b.orbit * 0.8 + R * 0.04;
        const r = R * b.size;
        const g = o.createRadialGradient(x, y, 0, x, y, r);
        if (b.light) {
          g.addColorStop(0, "rgba(255,255,255,0.55)");
          g.addColorStop(1, "rgba(255,255,255,0)");
        } else {
          g.addColorStop(0, "rgba(150,150,158,0.24)");
          g.addColorStop(1, "rgba(150,150,158,0)");
        }
        o.fillStyle = g;
        o.fillRect(x - r, y - r, r * 2, r * 2);
      }

      // Bottom shade, top highlight, darker rim for depth.
      const shade = o.createLinearGradient(0, -R, 0, R);
      shade.addColorStop(0, "rgba(255,255,255,0)");
      shade.addColorStop(1, light ? "rgba(90,90,98,0.42)" : "rgba(110,110,118,0.32)");
      o.fillStyle = shade;
      o.fillRect(-R, -R, R * 2, R * 2);

      const hi = o.createRadialGradient(-R * 0.32, -R * 0.46, 0, -R * 0.32, -R * 0.46, R * 0.5);
      hi.addColorStop(0, "rgba(255,255,255,0.7)");
      hi.addColorStop(1, "rgba(255,255,255,0)");
      o.fillStyle = hi;
      o.fillRect(-R, -R, R * 2, R * 2);

      // The $: heavy black glyph inside the sphere, drifting slightly with the swirl.
      o.save();
      o.rotate(tilt + Math.sin(swirl) * 0.04);
      o.translate(Math.cos(swirl * 0.7) * R * 0.02, R * 0.04);
      o.font = `900 ${Math.round(R * 1.15)}px ${family}`;
      o.textAlign = "center";
      o.textBaseline = "middle";
      o.fillStyle = `rgba(10,10,10,${ink})`;
      o.fillText("$", 0, 0);
      // A wisp of cloud over the glyph keeps it inside the sphere, not stamped on top.
      const wisp = o.createRadialGradient(R * 0.25 * Math.cos(swirl), -R * 0.2, 0, 0, 0, R * 0.9);
      wisp.addColorStop(0, "rgba(255,255,255,0.18)");
      wisp.addColorStop(1, "rgba(255,255,255,0)");
      o.fillStyle = wisp;
      o.fillRect(-R, -R, R * 2, R * 2);
      o.restore();

      const rim = o.createRadialGradient(0, 0, R * 0.72, 0, 0, R);
      rim.addColorStop(0, "rgba(70,70,78,0)");
      rim.addColorStop(1, light ? "rgba(60,60,68,0.38)" : "rgba(70,70,78,0.22)");
      o.fillStyle = rim;
      o.fillRect(-R, -R, R * 2, R * 2);
      o.restore();

      // Soft edge: feather the outline instead of a hard circle.
      o.globalCompositeOperation = "destination-in";
      const er = R * scale;
      const edge = o.createRadialGradient(cx, cy, er * 0.9, cx, cy, er);
      edge.addColorStop(0, "rgba(0,0,0,1)");
      edge.addColorStop(1, "rgba(0,0,0,0)");
      o.fillStyle = edge;
      o.fillRect(0, 0, off.width, off.height);
      o.globalCompositeOperation = "source-over";

      ctx.clearRect(0, 0, el.width, el.height);
      ctx.globalAlpha = alpha;
      ctx.drawImage(off, 0, 0);
      ctx.globalAlpha = 1;
    };

    const staticAlpha: Record<OrbState, number> = {
      idle: 0.7,
      connecting: 0.75,
      listening: 0.95,
      thinking: 0.85,
      speaking: 1,
      muted: 0.45,
      error: 0.4,
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { state: st, inputLevel: inp, outputLevel: out } = live.current;
      const target = st === "listening" ? read(inp) : st === "speaking" ? read(out) : 0;
      lvl += (Math.min(1, target * 2.2) - lvl) * 0.15; // smoothed, never jittery
      const sec = now / 1000;

      let speed = 1;
      let scale = 1;
      let squash = 0;
      let alpha = 0.95;
      let ink = 0.88;
      switch (st) {
        case "idle":
        case "connecting":
          speed = 0.5;
          breath += dt * ((Math.PI * 2) / 3);
          scale = 0.985 + 0.015 * Math.sin(breath); // 0.97 <-> 1.0 over ~3 s
          alpha = st === "idle" ? 0.7 : 0.78;
          break;
        case "listening":
          speed = 1 + lvl * 1.6;
          scale = 1 + lvl * 0.16;
          alpha = 0.92 + lvl * 0.08;
          break;
        case "thinking":
          speed = 0.8;
          alpha = 0.82 + 0.13 * (0.5 + 0.5 * Math.sin(sec * ((Math.PI * 2) / 1.8)));
          break;
        case "speaking":
          speed = 1.4 + lvl * 1.2;
          scale = 1.03 + lvl * 0.2;
          squash = lvl * 0.045 * Math.sin(sec * 9);
          alpha = 1;
          ink = 0.92;
          break;
        case "muted":
        case "error":
          speed = 0;
          scale = 0.96;
          alpha = staticAlpha[st];
          ink = 0.6;
          break;
      }
      swirl += dt * SWIRL * speed;
      draw(scale, squash, alpha, ink, st === "speaking" ? squash * 2.5 : 0);
      raf = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      cancelAnimationFrame(raf);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const onVisibility = () => (document.hidden ? cancelAnimationFrame(raf) : startLoop());

    if (reduce) {
      const st = live.current.state;
      draw(1, 0, staticAlpha[st], st === "muted" || st === "error" ? 0.6 : 0.88);
    } else {
      startLoop();
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // Redraw the static orb when the state changes under reduced motion.
  }, [size, box, light, reduce, reduce ? state : null]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      onTap?.();
    }
  };

  return (
    <div
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "button", tabIndex: 0, "aria-label": LABEL[state], onClick: onTap, onKeyDown: onKey })}
      className={`relative grid shrink-0 place-items-center rounded-full select-none outline-none ${decorative ? "" : `cursor-pointer focus-visible:ring-1 ${light ? "focus-visible:ring-ink/25" : "focus-visible:ring-white/30"}`} ${className ?? ""}`}
      style={{ width: box, height: box }}
    >
      <canvas
        ref={canvas}
        style={{ width: box, height: box, filter: light && !decorative ? "drop-shadow(0 18px 28px rgba(0,0,0,0.12))" : undefined }}
      />
      {state === "muted" && !decorative && (
        <span className={`absolute grid size-8 place-items-center rounded-full ${light ? "bg-ink text-white" : "bg-white text-ink"}`} style={{ right: box * 0.2, bottom: box * 0.2 }}>
          <MicOff className="size-4" strokeWidth={2.25} />
        </span>
      )}
    </div>
  );
}
