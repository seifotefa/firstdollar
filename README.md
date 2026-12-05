# First Dollar

**Find the first thing you should sell, and a clear path to your first sale.**

Built for Stan x HackAI 3.0: *leverage who you know to reach who you want.*

## The problem

Most creators never make their first dollar. People with a small audience, or none, don't know what to sell, who would buy it, or how to launch it. The people who already know them (coworkers, friends, family, a few hundred followers) are their best first buyers, and nobody helps them use that.

## How it works

A pathway of five steps, one at a time:

1. **About you.** A short interview about your work, your proof, your story, your time and your goal. Your résumé and LinkedIn fill in your track record.
2. **Your people.** Your audience data (Instagram via Apify, Insights screenshots) and your warm network: how many people know you personally and how many you can message directly.
3. **Your first product.** A model simulates every candidate product 10,000 times and ranks them by the chance of a first sale within your hours. You get one answer and the reasons behind it.
4. **Build it.** Write the product (ebook, mini-course, template or 1:1 coaching) with an AI-assisted editor.
5. **Launch week.** Seven days of posts and outreach, timed to the model's launch curve.

## How to run

Requires Node.js 22+. The model needs Python 3 and numpy.

```bash
cp .env.example platform/.env.local   # fill in what you have
npm install
npm run dev -w platform               # http://localhost:3000
```

The model API runs from the `model` branch:

```bash
python3 -m venv .venv && .venv/bin/pip install -r model/requirements.txt
.venv/bin/python -m api.server --port 8787
```

Open `http://localhost:3000/about?demo` to show the demo button, which plays the interview as Marcus Reid (a fictional persona).

## Repo layout

| Folder | Owner | What's in it |
|--------|-------|--------------|
| `platform/` | Seif | Next.js app: every screen, API routes, the audience data pull |
| `ai/` | Youseph | LLM calls: interview, candidate products, questionnaire, launch copy |
| `model/`, `api/`, `model_report/`, `validation/` | Tave | The model engine, its API, the report page and the validation run (`model` branch) |
| `contracts/` | Shared | Types every layer depends on |
| `scripts/` | Shared | Agent board tooling |

## Team

| Person  | Area     |
|---------|----------|
| Seif    | Platform |
| Youseph | AI       |
| Tave    | Model    |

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
