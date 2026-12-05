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

The model engine (Python 3.9+, numpy only) runs on its own:

```
python3 -m venv .venv
.venv/bin/pip install -r model/requirements.txt
.venv/bin/python -m model run model/examples/tiny_account.json --seed 42
.venv/bin/python -m model calibrate
.venv/bin/python -m pytest model/tests
```

Add `--json` to get the trade tickets as JSON on stdout. See [model/README.md](model/README.md) for the method and [model/schema.md](model/schema.md) for the input and output fields. Every assumption is in [model/priors.py](model/priors.py).
