# HackAI Toronto x Stan (working name TBD)

Taking people from 0 to 1: we turn a person's life into a dataset, model which product they should sell first and to whom, and give them a launch plan.

Built at HackAI Toronto x Stan, Dec 5 to 6, 2026.

## Team
- Seif Otefa
- Youseph El Khouly
- Tave La Rocque

## How it works
1. Onboarding interview: the creator tells us their story, work, skills, challenges, platforms and goals.
2. Audience upload: the creator adds their own audience analytics (platform aggregates only).
3. Model: we build a profile, score candidate products, and simulate first-month revenue with uncertainty.
4. Output: ideal customer profile, the top two products with price and expected revenue range, and a 2-week launch plan.

## Data and privacy
Everything is provided by the creator. We do not scrape anyone's data and we only use platform-provided aggregates about an audience.

## Run it
The app: to be filled in once the stack is chosen.

Setup once (Python 3.9+; the engine needs only numpy):

```
python3 -m venv .venv
.venv/bin/pip install -r model/requirements.txt
```

Three ways in, all from the repo root:

```
# 1. CLI: the full output as JSON on stdout
.venv/bin/python -m model run model/examples/marcus_banker_bb.json --seed 42 --json

# 2. API: a local HTTP server for the platform (POST /run, GET /example, GET /health)
.venv/bin/python -m api.server --port 8787

# 3. Report: run the engine and open the tear sheet in presentation mode
python3 model_report/make_report.py --run model/examples/marcus_banker_bb.json --seed 42 --present
```

Tests: `.venv/bin/python -m pytest model/tests api/tests`. Calibration check: `.venv/bin/python -m model calibrate`.

- [model/](model/README.md): the engine. Method in its README, fields in [model/schema.md](model/schema.md).
- [api/](api/INTEGRATION.md): a thin local HTTP wrapper so the platform can call the engine without learning its internals.
- [validation/](validation/README.md): tests the engine's reach curve against 120,357 YouTube channels (YouNiverse, CC BY 4.0).
- [model_report/](model_report/README.md): one self-contained HTML tear sheet from the engine's output.
- [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md): every parameter, its value, source and status. Regenerate with `python3 docs/make_assumptions.py`.
- [docs/SPEC.md](docs/SPEC.md): the product and the model, in one place.
