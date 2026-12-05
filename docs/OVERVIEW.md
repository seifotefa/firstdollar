# firstdollar: Model Overview for the Team

Dec 5, 2026

## What the model does

The model tells a creator which product to launch first, and how likely it is to make its first sale. It takes a creator profile (interview answers, uploaded analytics, work history, time budget, candidate products), simulates every candidate 10,000 times, and ranks them by probability of a first sale, inside the creator's hours budget. Each result comes with a range, the reasons behind it, and a 7-day launch curve.

Stanley generates the ideas; the model decides which one to launch. For Marcus, it ranked Stanley's 10 ideas and picked the training-split guide at about 77%.

## How it works

The creator is treated like a financial asset with factor exposures, and each product like a trade on those factors.

1. **Factor sheet.** Eight scores (expertise, credibility, transformation, reach, purchasing power, niche, demand pull, teaching capacity), each with an uncertainty and a quote from the interview as evidence.
2. **Fit per product.** Each product type leans on different factors (a course needs expertise, a download needs demand). Work history, weighted by relevance, seniority, tenure and verification, feeds expertise and credibility.
3. **Shrinkage.** Fit scores are pulled toward the group average in proportion to their uncertainty, so a weak guess can't win on noise.
4. **Reach.** Typical views per post follow a measured curve (views grow with followers to the power 0.71). With 10+ real posts, the creator's own views replace the curve.
5. **Conversion.** Calibrated so a typical creator in each follower tier reproduces Stan's published monthly sales (within 1%). Price, fit, format, audience segment, country mix and warm network adjust it.
6. **Simulation.** 10,000 draws per product, including a creator-level uncertainty shared across their products. Outputs: chance of a first sale, expected revenue, median, range, dollars per hour.
7. **Ranking.** Products over the hours budget drop below every product that fits. Within the budget: chance of a first sale first; near-ties broken by expected revenue.
8. **Checks.** Top products are re-simulated (winner's curse), and the weights are randomly perturbed 1,000 times to report how often #1 stays #1.
9. **After launch.** Real sales (or freebie comments) update the estimates, so the next recommendation uses the creator's own data.

## Inputs and outputs

The exact shapes are in `model/schema.md` (input) and `api/INTEGRATION.md` (output). A working example is `model/examples/marcus_banker_bb.json`.

| Input (profile JSON) | What it holds |
| --- | --- |
| Creator | Name, occupation, `fictional` flag for demo personas |
| Constraints | `hours_per_week`, `calls` (yes or no) |
| Audience | Followers, posts (views, likes, comments, reposts, shares, sponsored flag), growth, gender, age, countries, segments with shares |
| Experience | Jobs and achievements: title, topic, years, seniority, verification, outcomes |
| Warm network | Share of followers who know the creator, contacts they could message |
| Factors | The 8 factor scores with quotes (from the interview) |
| Products | Candidates: name, type, price, target segment, fit, size (guide or template, video hours, sessions), optional key risk |

| Output (per product ticket) | What it means |
| --- | --- |
| P(first sale), expected, median, p10 to p90 | Chance of at least one sale and the revenue range |
| $ per hour, creator hours, budget status | Whether it fits the creator's time |
| Drivers | Each multiplier from base rate to final rate, with a reason |
| Launch | Expected sales per day over a 7-day launch |
| Sanity | Purchases per 1,000 impressions against cold and warm bounds |
| Key risk | Flags like employer confidentiality |

Top level of the output: `stability` (how often #1 holds), `warnings`, `ranking_rule`, `conversion_basis` and `missing_fields`.

## How to run it

From the repo root, on the `model` branch. The engine needs Python 3 and numpy; the API and report use only the standard library.

```
git checkout model
python3 -m venv .venv
.venv/bin/pip install -r model/requirements.txt
```

Start the API (what the platform calls):

```
.venv/bin/python -m api.server --port 8787
```

| Endpoint | Use |
| --- | --- |
| `GET /health` | Check it's up and see the engine version |
| `GET /example` | Marcus's full profile, a working input to copy |
| `POST /run?seed=42` | Send a profile JSON, get the full ranking back (about 0.2 s) |

A bad profile returns 400 with a `problems` list. Requests from any localhost page are allowed, so the Next.js dev server can call it directly.

Build the results page for the demo:

```
python3 model_report/make_report.py --run model/examples/marcus_banker_bb.json --seed 42 --present --ai-assisted
open model_report/report.html
```

Before any demo or recording, run the safety check. It fails loudly if any demo number changed:

```
.venv/bin/python -m pytest model/tests -m demo -q
```

## Where Seif and Youseph plug in

The model already is the product confidence score in `contracts/signal.ts`, so nobody needs to build a second scoring engine. A `ModelResult` type matching the API output should be added to `/contracts` and posted on the board for acknowledgement.

**Seif (platform).** Onboarding builds the profile JSON (shape in `model/schema.md`), posts it to `POST /run`, and renders the result. Two options for the results screens: embed `model_report/report.html`, or rebuild the screens in Next.js from the JSON. The report already handles every field, so embedding is faster.

**Youseph (Stanley and AI).** Two jobs the model can't do:

- **Candidate products.** Stanley's ideas become the `products` list. Each needs a format, price, target segment and size; the fit score can start as a judged estimate.
- **Launch content.** Stanley writes the posts for the winner, pinned to the model's launch days (1, 3, 4 and 7). Marcus's six posts exist already under `@marcusreid`.

Stanley's output stays out of the public repo; the HackAI rules say anything Stan provides is for hackathon use only.

**Optional: `/data`.** YouTube demand signals could feed the demand-pull factor. Skip Reddit: API approval takes weeks.

## Demo flow

Six screens, about 4 minutes. The persona is Marcus Reid (fictional, labelled on screen): an IB associate in Toronto and amateur physique competitor, with 14,200 Instagram followers, 4 hours a week and no calls.

| # | Screen | What it shows | Owner |
| --- | --- | --- | --- |
| 1 | Onboarding | Interview answers and analytics upload | Seif |
| 2 | Tear sheet | 8 factors with quotes; audience as 'the asset' | Tave |
| 3 | Stanley's ideas, ranked | 10 ideas ranked by chance of a first sale, with budget flags and key risks | Youseph + Tave |
| 4 | Why #1 | Drivers waterfall; '#1 holds in 92% of weight perturbations' | Tave |
| 5 | Launch week | Daily sales curve with Stanley's posts on days 1, 3, 4 and 7 | Tave + Youseph |
| 6 | Monday | Freebie comments ('comment TEMPLATE') update the estimate | All |

The line that ties it together: Stanley builds the list, our model decides which one to launch, and Stanley writes the launch.

Timeline: feature freeze Sunday 10:00; record the 2-minute horizontal video 10:00 to 12:30; submit by 16:30 (deadline 17:00); demos at 17:30.

## Numbers to quote and honest limits

| Claim | Number |
| --- | --- |
| Calibration | Typical creator in each tier reproduces Stan's average monthly sales within 1% |
| Reach validation | Was 3 to 13% of real views per follower across 136,470 YouTube channels (YouNiverse, EPFL); after the fix, inside the real middle 50% in every tier |
| Marcus's pick | Training-split guide, about 77% chance of a first sale, $514 expected in the first month |
| Stability | #1 holds in 92% of weight perturbations; only the guide's writing time can flip it |
| Launch week | About 13 expected sales, 40% on day 1 |
| Rigour | 126 parameters, each labelled measured, sourced or assumed (`docs/ASSUMPTIONS.md`); 211 tests plus a demo safety check |

Say these limits before a judge does:

- No published study links creator signals to a first sale, so every weight is a sourced or labelled prior. The post-launch loop is the real validation.
- Stan publishes tier averages, not medians, so the model adds creator-level uncertainty to avoid overconfident probabilities.
- The reach check uses YouTube data from 2019, not Instagram.
- Marcus is fictional; his numbers are invented and anchored to Stan's tier data.
