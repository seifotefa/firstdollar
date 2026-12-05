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
| `components/people/` | Step 2: social accounts, résumé upload, and the "ask your people" form |
| `components/ask/`, `app/ask/[id]/` | The public form friends, family and followers fill in (no sidebar, phone first) |
| `lib/ask/` | Form questions, validation, summary, the mapping to the model's `warm_network` (`form.ts`), and the file store (`store.ts`, `platform/.data/`, gitignored) |
| `app/api/forms/` | `POST` make a form → `{ id, secret, share_path }`. `GET :id/go` counts the open and redirects to `/ask/:id` (the link people share). `POST :id/responses` saves an answer; `GET :id/responses` with `x-form-secret` reads them. |
| `components/product/` | Step 3: what goes in, the live model run, a stage-by-stage walk through what the engine did, and the answer |
| `lib/model/` | `input.ts` builds the model profile from everything collected; `result.ts` types the output; `format.ts` number formats and tweens |
| `app/api/model/run/` | Proxies the model API (`MODEL_API_URL`, default `http://localhost:8787`) so phones never need port 8787 |
| `app/api/resume/` | `POST` multipart `file` (PDF or .txt) → `{ file_name, pages, text }`. Nothing stored on the server. |
| `lib/socials/` | Apify scrapers for Instagram, TikTok, X, LinkedIn, plus GitHub's free API (`scrape.ts`, server only), handle parsing, and the mapping to the model's `audience` block (`audience.ts`) |
| `app/api/socials/` | `POST { platform, handle }` → one normalised `SocialProfile`. Needs `APIFY_API_TOKEN` in `platform/.env.local`. Every result is saved in `platform/.cache/socials/` and reused; delete a file to pull that account again. |
| `components/build/`, `lib/build/` | Step 4: the editor (TipTap). Formats and starting structures (`formats.ts`), the saved document (`types.ts`, kept on the profile as `build`), PDF export through the print dialog (`export.ts`), writer's notes and page breaks (`extensions.ts`), and the AI assist contract (`assist.ts`) |
| `app/api/build/assist/` | `POST AssistRequest` → `AssistResponse`: rewrites (two versions to pick from), title/heading options, questions, drafts from the creator's answers, reviews, section plans. Temporary bridge to local `claude -p` in `lib/build/assist.server.ts` until ai-agent ships `editorAssist` |
| `components/launch/`, `lib/launch/` | Step 5: the plan and its tasks (`plan.ts`, kept on the profile as `launch`), and launch copy (`write.server.ts`, same temporary `claude -p` bridge) |
| `app/api/launch/write/` | `POST { mode: "all" \| "one", ... }` → every message rewritten, or two versions of one |
| `lib/pathway.ts` | Step order and lock rules |
| `lib/profile/` | The creator profile in the model's shape (`model/schema.md`) and the store that keeps it in the browser |
| `lib/onboarding/interview.ts` | Step 1 questions and the profile field each answer fills. ai-agent's interview replaces the wording later. |
| `lib/demo/marcus.profile.json` | Marcus Reid, the fictional demo persona (from `model/examples/`) |

## Status

| Step | State |
|---|---|
| 1 About you | Live (text interview) and demo (`/about?demo`). Voice interview (ElevenLabs, on `ai`) not wired in. |
| 2 Your people | Live: social pull (Instagram, TikTok, X, LinkedIn via Apify; GitHub free API), cached on disk, no re-scrapes. Résumé upload (PDF/txt text). Shareable form: multiple-choice questions generated per creator, answers feed the model's warm network and each idea's fit. |
| 3 Your first product | Live against the model API (`MODEL_API_URL`, default `http://localhost:8787`). Shows the run: reach, 10,000 simulated months per idea, hours cut, rank, stress test, then one answer. Uses the profile's `candidate_products` (demo) or ideas the creator types. |
| 4 Build it | Live: rich editor (sections, lists, checklists, tables, quotes, notes that never print, page breaks), six formats (PDF guide, template pack, mini-course workbook, coaching kit, workshop handout, community guide), start from a structure or an AI plan built on the interview. AI: AI suggestions 1/2/3 + "write your own" for title, subtitle and headings; two versions for rewrites of a selection; "ask me questions" then a draft from the answers; section review. Gaps the AI can't fill show as red `[ADD: …]`. Export to PDF (cover, contents). Saved in localStorage. |
| 5 Launch week | Live: the model's launch curve (expected sales per day, about the chance of a first sale by each day, push days 1/3/4/7), then a day-by-day checklist from "get ready" to "last call". DMs are split by tie strength (close contacts day 1, the rest day 3, acquaintances day 4), posts if there's an audience. "Write my launch week" has the AI write every message from the interview and the product's own text; each message has AI suggestions 1/2 + write your own, Copy (with the Stan link filled in) and done ticks. After the week, real sales go back into the model as `past_sales` and it re-runs. |

Not yet connected: ai-agent's interview → profile, `recommendTop3`, adaptive questionnaire and voice onboarding (all on `ai`); storage (localStorage and `.data/` files for now).

## Running the model locally

The model lives on the `model` branch. Run it from a separate worktree so this branch stays clean:

```
git worktree add --detach ../firstdollar-model origin/model
cd ../firstdollar-model && python3 -m venv .venv && .venv/bin/pip install numpy
.venv/bin/python -m api.server --port 8787
```
- Progress is saved in localStorage until storage is set up.
