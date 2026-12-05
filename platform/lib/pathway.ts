import type { LucideIcon } from "lucide-react";
import { CalendarDays, LineChart, MessageCircle, PenLine, Sparkles, Users } from "lucide-react";

/** The six steps of the First Dollar pathway, in order. */
export const STEPS = [
  { id: "about", href: "/about", title: "About you", hint: "A short chat", icon: MessageCircle },
  { id: "people", href: "/people", title: "Your people", hint: "Friends, and who they know", icon: Users },
  { id: "product", href: "/product", title: "Your first product", hint: "What the model picks", icon: Sparkles },
  { id: "build", href: "/build", title: "Build it", hint: "Write it with AI", icon: PenLine },
  { id: "launch", href: "/launch", title: "Launch week", hint: "Seven days, step by step", icon: CalendarDays },
  { id: "track", href: "/track", title: "Track it", hint: "Sales, intros, what's next", icon: LineChart },
] as const satisfies readonly { id: string; href: string; title: string; hint: string; icon: LucideIcon }[];

export type StepId = (typeof STEPS)[number]["id"];

export type StepState = "done" | "current" | "locked";

/** A step is open once every step before it is done. */
export function stepState(id: StepId, completed: readonly StepId[]): StepState {
  if (completed.includes(id)) return "done";
  const index = STEPS.findIndex((s) => s.id === id);
  const open = STEPS.slice(0, index).every((s) => completed.includes(s.id));
  return open ? "current" : "locked";
}

export function nextStep(id: StepId) {
  const index = STEPS.findIndex((s) => s.id === id);
  return STEPS[index + 1];
}
