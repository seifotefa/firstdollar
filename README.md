# firstdollar — Stanley

**Turn the audience you already have into your first real buyers.**

## The problem

Lots of creators have an audience but can't convert it. A creator with 10,000 followers and 10 buyers has a 0.1% conversion rate. Usually the audience isn't the issue: the product is aimed at the wrong problem, priced wrong, or never tested with the people who already trust the creator.

## What Stanley does

1. **Scores your current product.** A confidence score from 0 to 100, built from four parts: demand, fit, price and proof. Every number cites real evidence (YouTube videos, Reddit threads, competitor products, audience answers).
2. **Recommends better products.** Product ideas for your audience, with format, price range, target segment and confidence, each backed by the signals behind it.
3. **Asks the people who already know you.** Stanley writes 3-4 short questions and gives you a public form to send to followers, buyers and friends: what they're stuck on, what they'd pay for, and why they haven't bought yet. Their answers feed straight into the score.
4. **Finds warm paths.** People who answer can (with consent) name others who have the same problem. Stanley matches those introductions to the segment each recommendation targets, so your first buyers come through people who already know you.

## Architecture

```
            ┌──────────────── /contracts (shared types, interfaces, fixtures) ────────────────┐
            │                                                                                 │
 YouTube ─┐ │  /data  (data-agent)        /ai  (ai-agent)              /platform (platform-agent)
 Reddit  ─┼─┼─▶ ingest, clean, store ──▶  Stanley engine:        ──▶  Next.js app: onboarding,
 Audience ┘ │   signals + responses       scoreProduct, recommend,    audience form, dashboard,
            │                             askQuestions, warmPaths     API routes
            └──────────────────────────── Supabase (Postgres) ─────────────────────────────────┘
```

- **/data** pulls demand signals from the YouTube Data API and Reddit API, cleans them, and stores them with audience responses.
- **/ai** is the Stanley engine: product confidence score (`0.35·demand + 0.30·fit + 0.20·price + 0.15·proof`), recommendations, LLM prompts, the audience questions and warm paths.
- **/platform** is the Next.js app (App Router) with onboarding, the public audience form, the dashboard and the API routes.
- **/contracts** holds the types and interfaces all three layers share: [`types.ts`](contracts/types.ts), [`interfaces.md`](contracts/interfaces.md) and sample [`fixtures/`](contracts/fixtures/).

## How to run

Requires Node.js 22+.

```bash
cp .env.example platform/.env.local   # fill in the keys below
npm install
npm run dev -w platform               # http://localhost:3000
```

| Variable | Used by |
|----------|---------|
| `YOUTUBE_API_KEY` | data |
| `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | data |
| `ANTHROPIC_API_KEY` | ai |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | storage |

Without keys, every layer falls back to the sample data in `contracts/fixtures/`.

## Team

| Person  | GitHub            | Role                                   |
|---------|-------------------|----------------------------------------|
| Seif    | @seifotefa        | Platform: Next.js app, onboarding, dashboard, auth, API |
| Youseph | @Youseph-Elkhouly | AI: Stanley engine, scoring, recommendations, prompts |
| Tave    | @<tave-gh>        | Data: YouTube + Reddit ingestion, cleaning, storage |

Built with three coding agents (platform-agent, ai-agent, data-agent) that coordinate through a single GitHub issue. See [AGENTS.md](AGENTS.md).
