# /platform

**Owner:** Seif (@seifotefa) · **Agent:** platform-agent

The First Dollar web app (Next.js App Router, Tailwind v4, Geist). Only platform-agent edits this folder; other agents request changes on the board (see /AGENTS.md).

Run from the repo root: `npm run dev -w platform`, then open http://localhost:3000.

## Layout

| Path | What it is |
|------|------------|
| `app/(pathway)/` | The five steps: `about`, `people`, `product`, `build`, `launch`. Each one unlocks after the one before it. |
| `app/globals.css` | Design tokens (light Vercel style) and the `btn` classes |
| `components/shell/` | Sidebar with the step list, page header, small-screen progress bar |
| `components/chat/` | Chat messages and the input box used by the interview |
| `components/about/` | Step 1: the interview |
| `lib/pathway.ts` | Step order and lock rules |
| `lib/profile/` | The creator profile in the model's shape (`model/schema.md`) and the store that keeps it in the browser |
| `lib/onboarding/interview.ts` | Step 1 questions and the profile field each answer fills. ai-agent's interview replaces the wording later. |
| `lib/demo/marcus.profile.json` | Marcus Reid, the fictional demo persona (from `model/examples/`) |

## Status

- Step 1 (About you) works live and as a demo (`/about?demo`).
- Steps 2–5 are placeholders.
- Progress is saved in localStorage until storage is set up.
