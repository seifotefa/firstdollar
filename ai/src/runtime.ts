// Clock and id source. Real by default; check.ts switches to a deterministic
// runtime so identical inputs produce byte-identical outputs.
import { randomUUID } from "node:crypto";

let deterministic = false;
let tick = 0;
let counter = 0;
let start = 0;

export function useDeterministicRuntime(startIso = "2026-12-05T12:00:00.000Z"): void {
  deterministic = true;
  start = Date.parse(startIso);
  tick = 0;
  counter = 0;
}

export function now(): string {
  if (!deterministic) return new Date().toISOString();
  return new Date(start + 1000 * tick++).toISOString();
}

export function newId(prefix: string): string {
  if (!deterministic) return `${prefix}_${randomUUID()}`;
  return `${prefix}_${String(++counter).padStart(4, "0")}`;
}
