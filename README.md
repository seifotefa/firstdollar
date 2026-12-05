# firstdollar — Stanley

**Turn the audience you already have into your first real buyers.**

## The problem

Lots of creators have an audience but can't convert it. A creator with 10,000 followers and 10 buyers has a 0.1% conversion rate. Usually the audience isn't the issue: the product is aimed at the wrong problem, priced wrong, or never tested with the people who already trust the creator.

## What Stanley does

1. **Scores your current product.** A confidence score from 0 to 100, built from four parts: demand, fit, price and proof. Every number cites real evidence (YouTube videos, Reddit threads, competitor products, audience answers).
2. **Recommends better products.** Product ideas for your audience, with format, price range, target segment and confidence, each backed by the signals behind it.
3. **Asks the people who already know you.** Stanley writes 3-4 short questions and gives you a public form to send to followers, buyers and friends: what they're stuck on, what they'd pay for, and why they haven't bought yet. Their answers feed straight into the score.
4. **Finds warm paths.** People who answer can (with consent) name others who have the same problem. Stanley matches those introductions to the segment each recommendation targets, so your first buyers come through people who already know you.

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
