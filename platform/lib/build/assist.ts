/**
 * The editor's AI assist: what the editor asks for and what comes back.
 * Shared by the editor (client) and POST /api/build/assist (server).
 *
 * The rule behind every action: the assistant works from the creator's own
 * words (interview, form answers, what's on the page, answers to its
 * questions). Where it would need a fact it doesn't have, it leaves an
 * [ADD: ...] gap for the creator instead of making one up.
 */

export type AssistAction =
  | "tighten" // cut filler, keep the meaning and voice
  | "concrete" // swap vague claims for specifics, gaps where specifics are missing
  | "expand" // develop the selected idea using the creator's own material
  | "simplify" // plainer words, shorter sentences
  | "fix" // spelling and grammar only
  | "continue" // the next paragraph after the cursor
  | "custom" // the creator's own instruction
  | "questions" // ask the creator what this section needs from them
  | "draft" // write the section from the creator's answers only
  | "autofill" // write an empty section from what the creator already said (interview, profile, the section's note)
  | "review" // a hard editor's notes on the section
  | "outline" // section structure for the whole product
  | "options"; // three alternatives for a title, subtitle or section heading

export const SELECTION_ACTIONS: { id: AssistAction; label: string }[] = [
  { id: "tighten", label: "Tighten" },
  { id: "concrete", label: "Make concrete" },
  { id: "expand", label: "Expand" },
  { id: "simplify", label: "Simplify" },
  { id: "fix", label: "Fix grammar" },
];

export type AssistCreator = {
  name?: string;
  occupation?: string;
  /** Interview answers from step 1, verbatim. */
  interview?: Record<string, string>;
  /** Short lines of experience ("M&A associate, 2021–now"). */
  experience?: string[];
  /** What friends and followers said about them (step 2 form). */
  vouches?: string[];
};

export type AssistRequest = {
  action: AssistAction;
  product: { name: string; type: string; format: string; price: number | null; thesis?: string | null; target_segment?: string | null };
  creator: AssistCreator;
  /** Headings of the whole document, in order. */
  outline: string[];
  /** The section the cursor is in. Notes (writer prompts) are left out. */
  section?: { heading: string; text: string };
  /** Selected text, for the selection actions and custom. */
  selection?: string;
  /** Text just before the cursor, for continue. */
  before?: string;
  /** The creator's instruction, for custom. */
  instruction?: string;
  /** What to suggest alternatives for, with its current text (options). */
  field?: "title" | "subtitle" | "heading";
  current?: string;
  /** The section's writer's note (what it's for), for autofill. */
  note?: string;
  /** Questions and the creator's answers, for draft. */
  answers?: { q: string; a: string }[];
};

export type AssistResponse =
  /** One version, or two to choose from for rewrites of a selection. */
  | { kind: "text"; versions: string[] }
  | { kind: "options"; options: string[] }
  | { kind: "questions"; questions: string[] }
  | { kind: "notes"; notes: { quote?: string; note: string }[] }
  | { kind: "outline"; sections: { heading: string; purpose: string; prompts: string[] }[] };

/** Rewrites that come back as two versions to pick from. */
export const TWO_VERSIONS: AssistAction[] = ["tighten", "concrete", "expand", "simplify", "custom"];

/** Matches a gap the creator still has to fill, e.g. [ADD: your revenue last month]. */
export const GAP_RE = /\[ADD:[^\]]*\]/g;
