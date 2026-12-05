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
| 4 Build it | Not live (placeholder). |
| 5 Launch week | Not live (placeholder). |

Not yet connected: ai-agent's interview → profile, `recommendTop3`, adaptive questionnaire and voice onboarding (all on `ai`); storage (localStorage and `.data/` files for now).

## Running the model locally

The model lives on the `model` branch. Run it from a separate worktree so this branch stays clean:

```
git worktree add --detach ../firstdollar-model origin/model
cd ../firstdollar-model && python3 -m venv .venv && .venv/bin/pip install numpy
.venv/bin/python -m api.server --port 8787
```
- Progress is saved in localStorage until storage is set up.
