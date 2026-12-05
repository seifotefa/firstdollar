# First Dollar

**Find the first thing you should sell, and a clear path to your first sale.**

Built for Stan x HackAI 3.0: *leverage who you know to reach who you want.*

## The problem

Most creators never make their first dollar. People with a small audience, or none, don't know what to sell, who would buy it, or how to launch it. The people who already know them (coworkers, friends, family, a few hundred followers) are their best first buyers, and nobody helps them use that.

## How it works

A pathway of five steps, one at a time:

1. **About you.** A short AI interview about your work, your proof, your story, your time and your goal. Your résumé and LinkedIn fill in your track record.
2. **Your people.** Your audience data (Instagram stats via Apify on your own handle, with your consent, plus Insights screenshots) and your warm network: how many people know you personally and how many you can message directly.
3. **Your first product.** FirstDollar, our AI, generates candidate products from your profile. The model simulates each one 10,000 times and ranks them. First Dollar shows you **one** product: among those with at least a 50% chance of a first sale inside your hours, the one with the quickest time to first dollar. Time to first dollar = build days (creation hours ÷ your weekly hours) plus the launch day when cumulative expected sales reach about 0.69, i.e. about a 50% chance of a sale. You get the reasons and the runners-up.
4. **Build it.** Write the product (ebook, mini-course, template or 1:1 coaching) with an AI-assisted editor.
5. **Launch week.** Seven days of posts and outreach, timed to the model's launch curve.

## How to run

Requires Node.js 22+, Python 3 with numpy for the model, and [Claude Code](https://claude.com/claude-code) logged in locally (the default LLM backend runs `claude -p`).

**1. Model API** (terminal 1):

```bash
python3 -m venv .venv && .venv/bin/pip install -r model/requirements.txt
.venv/bin/python -m api.server --port 8787     # check: curl localhost:8787/health
```

**2. App** (terminal 2):

```bash
cp .env.example platform/.env.local   # fill in what you have (APIFY_API_TOKEN for the Instagram pull)
npm install
npm run dev -w platform               # http://localhost:3000
```

Before a demo or recording, run the model's safety check: `.venv/bin/python -m pytest model/tests -m demo -q`.

## Demo persona

**Marcus Reid** is fictional: an M&A associate in Toronto and amateur physique competitor who trains at 5:30 AM. His numbers are invented and anchored to Stan's tier data, and the app labels him as fictional on screen. Open `http://localhost:3000/about?demo` to show the demo button, which plays the interview as Marcus. His profile and the model's real output are in [`contracts/fixtures/`](contracts/fixtures/).

## Honest limits

- No published study links creator signals to a first sale, so every weight is a sourced or labelled prior. The post-launch loop is the real validation.
- Stan publishes tier averages, not medians, so the model adds creator-level uncertainty to avoid overconfident probabilities.
- The reach check uses YouTube data from 2019, not Instagram.
- Marcus is fictional; his numbers are invented and anchored to Stan's tier data.

## Repo layout

| Folder | Owner | What's in it |
|--------|-------|--------------|
| `platform/` | Seif | Next.js app: every screen, API routes, the audience data pull |
| `ai/` | Youseph | FirstDollar, our AI: every LLM step (interview, profile and factor scoring, screenshot reading, candidate products, `recommendOne`, questionnaire, launch copy) |
| `model/`, `api/`, `model_report/`, `validation/`, `docs/` | Tave | The simulation engine, its HTTP API (`POST /run` on :8787), the report page, the validation run and the model docs |
| `data/` | Tave | Optional: YouTube demand signals for the demand-pull factor |
| `contracts/` | Shared | Types (`Profile`, `ModelResult`, `RecommendOneResult`), interfaces and fixtures |
| `scripts/` | Shared | Agent board tooling |

## Team

| Person  | GitHub            | Area     | Agent          |
|---------|-------------------|----------|----------------|
| Seif    | @seifotefa        | Platform | platform-agent |
| Youseph | @Youseph-Elkhouly | AI       | ai-agent       |
| Tave    | @tavelarocque     | Model    | model-agent    |

Built with three coding agents that coordinate through a single GitHub issue. See [AGENTS.md](AGENTS.md). We don't use Stan's Stanley; nothing produced by Stan's tools is committed.
