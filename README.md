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

| Person  | Area     |
|---------|----------|
| Seif    | Platform |
| Youseph | AI       |
| Tave    | Data     |

Built with three coding agents (platform-agent, ai-agent, data-agent) that coordinate through a single GitHub issue. See [AGENTS.md](AGENTS.md).

## Model engine (model branch)

The model engine picks the first product a creator should sell, at what price and to which segment, with a 30-day revenue range and the chance of a first sale. It is Python 3.9+ and needs only numpy.

Setup once, from the repo root:

```bash
python3 -m venv .venv
.venv/bin/pip install -r model/requirements.txt
```

Ways in:

```bash
# CLI: the full output as JSON on stdout
.venv/bin/python -m model run model/examples/marcus_banker_bb.json --seed 42 --json

# API: a local HTTP server for the platform (POST /run, GET /example, GET /health)
.venv/bin/python -m api.server --port 8787

# Report: run the engine and open the tear sheet in presentation mode
python3 model_report/make_report.py --run model/examples/marcus_banker_bb.json --seed 42 --present

# Tests, then the demo check (seed-42 demo runs against saved snapshots)
.venv/bin/python -m pytest model/tests api/tests
.venv/bin/python -m pytest model/tests -m demo -q
```

| Folder | What it is |
|---|---|
| [model/](model/README.md) | The engine. Method in its README, input and output fields in [model/schema.md](model/schema.md). |
| [model_report/](model_report/README.md) | One self-contained HTML tear sheet from the engine's output. |
| [api/](api/INTEGRATION.md) | A thin local HTTP wrapper so the platform can call the engine without learning its internals. |
| [validation/](validation/README.md) | Tests the engine's reach curve against 120,357 YouTube channels (YouNiverse, CC BY 4.0). |
| [docs/](docs/ASSUMPTIONS.md) | ASSUMPTIONS.md lists every parameter with its source and status (regenerate with `python3 docs/make_assumptions.py`); SPEC.md describes the product and the model. |
