# firstdollar: Model Overview for the Team

Dec 5, 2026. Figures are from engine commit f1496ed (engine 0.7.0) at seed 42.

## What the model does

The model tells a creator which product to launch first, and how likely it is to make its first sale. It takes a creator profile (interview answers, audience data, work history, warm network, time budget and candidate products), simulates every candidate 10,000 times, and ranks them by the chance of a first sale within the creator's hours. Each result comes with a revenue range, the reasons behind it, how robust the pick is, and a 7-day launch curve.

The candidate products come from the creator's own ideas or from the AI layer; the model scores and ranks them. For Marcus, the fictional demo persona, it scores six candidate products (1:1 coaching is ruled out because he takes no calls) and picks The 4-Hour Banker Program.

## How it works

The creator is treated like a financial asset with factor exposures, and each product like a trade on those factors.

1. **Factor sheet.** Eight scores (expertise, credibility, transformation, reach, purchasing power, niche, demand pull, teaching capacity), each with an uncertainty and a quote from the interview as evidence.
2. **Fit per product.** Each product type leans on different factors (a course needs expertise, a download needs demand). Work history, weighted by relevance, seniority, tenure and verification, feeds expertise and credibility.
3. **Shrinkage.** Fit scores are pulled toward the group average in proportion to their uncertainty, so a weak guess can't win on noise.
4. **Reach.** Typical views per post follow a measured curve (views grow with followers to the power 0.71). With 10 or more real posts, the creator's own views replace the curve.
5. **Conversion.** Calibrated so a typical creator in each follower tier reproduces Stan's published average monthly sales, within 1% in every tier. Price, fit, format, audience segment, country mix and warm network adjust it.
6. **Two channels.** Sales come from posts (reach times conversion) and from direct messages to people who know the creator (the warm network, with its own outreach rate by tie strength). A creator with zero followers is ranked on the warm channel alone.
7. **Simulation.** 10,000 draws per product, including a creator-level multiplier shared by all of that creator's products, so products are compared for the same unknown creator and probabilities are not overconfident. Outputs: chance of a first sale, expected revenue, median, range, dollars per hour.
8. **Ranking.** Products over the hours budget drop below every product that fits. Within the budget: chance of a first sale first; when two products are within 2 points, the one with the higher expected revenue goes first.
9. **Checks.** The top products are re-simulated on fresh draws (winner's curse), and the assumptions are randomly perturbed 1,000 times to report how often #1 stays #1 and which parameter flips it most.
10. **After launch.** Real launch results update the estimates and give a keep, pivot or too-early verdict. See "After launch" below.

## The demo numbers

These are the frozen demo figures. A demo check fails if any of them changes.

| Claim | Number |
| --- | --- |
| Marcus's pick | The 4-Hour Banker Program: 88.2% chance of a first sale, $580 expected in the first 30 days |
| Runner-up | 45-Minute Family Meal Prep system: 88.0%, $296 |
| Why the pick wins | The two are within 2 points, so the near-tie rule ranks by expected revenue, where the Banker Program earns about twice as much |
| Stability | #1 holds in 55.3% of 1,000 perturbed runs; 89.9% with AI-assisted drafting, which cuts the guide's writing time from 12 to 8.4 hours. The guide's writing time is what flips it most. |
| Seed noise | The same #1 on 50 of 50 random seeds (validation/robustness/README.md) |
| Zero audience | First Tax Year as a Freelancer: 69.9%, $90, from the warm network alone (model/examples/zero_audience.json) |
| Draws | 10,000 simulated launches per product |
| Calibration | A typical creator in each follower tier reproduces Stan's average monthly sales within 1% |
| Reach validation | The first reach curve sat at 3% to 13% of real views per follower; after the fix it is inside the real middle 50% in every tier (validation/README.md, 120,357 YouTube channels with usable 2019 data) |
| Rigour | 163 parameters, each labelled measured, sourced, assumption or setting (docs/ASSUMPTIONS.md); 315 tests, including 3 demo checks |

Counts were read from the repo at commit f1496ed: the "Totals" line of docs/ASSUMPTIONS.md, and `pytest --collect-only` on model/tests and api/tests.

## What if

The report can show a What if panel beside "Why this product": a slider for hours per week (1 to 10) and a switch for AI-assisted drafting. It is built from 20 extra engine runs at build time, so it works offline on stage. For Marcus, moving from 4 to 2 hours a week with AI drafting off puts the Banker Program's 12-hour build over budget, and Meal Prep takes over as #1.

```
python3 model_report/make_report.py --run model/examples/marcus_banker_bb.json --seed 42 --present --ai-assisted --what-if
```

## After launch

Once a product has launched, add `launch_results` (views, sales, and optionally the contacts messaged and the sales they brought) to the profile and run it again. The model updates the launched product's conversion with the real data, carries the share of the evidence that is about the creator over to the other products, and returns a verdict: keep, pivot (with the product to switch to and a brief for the next idea), or too early, with the views still needed. Continuing counts the audience as having seen the offer and the contacts as already asked. Sales from friends and contacts update the warm outreach rate rather than the per-view rate. Final validation numbers are still being produced; see api/INTEGRATION.md for the fields and validation/after_launch/ for the method.

## Referral chain

When a creator's contacts opt in to hear about the launch, the model can simulate the product being passed on, hop by hop: how many people each opener brings in, the expected recipients and buyers at each hop, and the hop where the chain fades. It is reported in its own block and never changes the ranking. Observed hop data, once a launch has happened, updates the reshare and open rates. Final numbers are still being settled; see api/INTEGRATION.md.

## Inputs and outputs

The exact shapes are in `model/schema.md` (input) and `api/INTEGRATION.md` (output). A working example is `model/examples/marcus_banker_bb.json`.

| Input (profile JSON) | What it holds |
| --- | --- |
| Creator | Name, occupation, `fictional` flag for demo personas |
| Constraints | `hours_per_week`, `calls` (yes or no) |
| Audience | Followers, posts (views, likes, comments, reposts, shares, sponsored flag), growth, gender, age, countries, segments with shares |
| Experience | Jobs and achievements: title, topic, years, seniority, verification, outcomes |
| Warm network | Share of followers who know the creator, contacts they could message (close and acquaintance), optional referral settings |
| Factors | The 8 factor scores with quotes (from the interview) |
| Products | Candidates: name, type, price, target segment, fit, size (guide or template, video hours, sessions), optional key risk |
| Past sales and launch results | Optional: real sales from posts and from direct messages, and per-product launch results |

| Output (per product ticket) | What it means |
| --- | --- |
| P(first sale), expected, median, p10 to p90 | Chance of at least one sale and the revenue range |
| $ per hour, creator hours, budget status | Whether it fits the creator's time |
| Channels | Expected sales from posts and from the warm network |
| Drivers | Each multiplier from base rate to final rate, with a reason |
| Launch | Expected sales per day over a 7-day launch, about 40% on day 1 |
| Sanity | Purchases per 1,000 impressions against cold and warm bounds |
| Key risk | Flags like employer confidentiality |

Top level of the output: `stability`, `warnings`, `ranking_rule`, `conversion_basis`, `missing_fields`, `surface` (chance of a first sale over price and reach for #1), `after_launch` and `referral` (null unless their inputs are given).

## How to run it

From the repo root, on the `model` branch. The engine needs Python 3 and numpy; the API and report use only the standard library.

```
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

A bad profile returns 400 with a `problems` list. Requests from any localhost page are allowed.

Before any demo or recording, run the safety check. It fails loudly if any demo number changed:

```
.venv/bin/python -m pytest model/tests -m demo -q
```

## How the app uses it

The platform builds the profile from the interview, the audience pull, the résumé and the ask-your-people form, and calls the model through `POST /api/recommend`, which runs `POST /run` once. Step 3 shows the run and the answer; steps 4 and 5 read `ticket.hours` and `ticket.launch` from the same response; step 5's results card sends real sales back. The model's #1 is `tickets[0]`: any re-sort downstream should keep it first, so the app and the report agree on stage.

## Honest limits

Say these before a judge does:

- No published study links creator signals to a first sale, so every weight is a sourced or labelled prior. Real launches are the validation.
- Stan publishes tier averages, not medians, so the model adds creator-level uncertainty to avoid overconfident probabilities.
- The reach check uses YouTube data from 2019, not Instagram.
- Marcus is fictional; his numbers are invented and anchored to Stan's tier data.
