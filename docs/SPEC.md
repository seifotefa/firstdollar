# Spec

Status: draft. Model sections rewritten on Sat Dec 5 to match engine 0.7.0; numbers live in [ASSUMPTIONS.md](ASSUMPTIONS.md). Change freely; this is the team's shared source of truth.

## One line
We take people from 0 to 1: turn your life into a dataset, model the product you should sell first and who will buy it, and hand you the launch plan.

## Flow
1. Onboarding interview (voice or text, one question at a time).
2. Audience upload (screenshots or exports of the creator's own Instagram or LinkedIn insights).
3. Profile on screen: the "person factor sheet".
4. Model run: candidate products scored and simulated.
5. Results: ideal customer card, top two product "trade tickets", 2-week launch plan.

## Onboarding interview (about 8 questions)
Each question fills a part of the profile.
1. Walk me through your work history. What is the hardest thing you have done at work? (credibility, domain depth)
2. What do people ask you for help with? (skills, product candidates)
3. What challenges have you overcome in life? (story, transformation angle)
4. What hobbies or interests are you serious about? (niche)
5. Which platforms are you on, roughly how many followers, and who comments on your posts? (audience)
6. What do your followers or friends ask you about? (demand signal)
7. How many hours a week can you give this, and would you do 1:1 calls? (product type, capacity)
8. What would a good first month look like in dollars? (target)

## Profile fields (the dataset)
- Experiences: role, field, years, evidence quote.
- Skills: name, proficiency 1 to 5, evidence quote, standard taxonomy code if mapped.
- Story: challenges overcome, transformation (from, to).
- Interests and niche.
- Audience: platforms, follower counts, aggregate demographics (job titles, industries, seniority, location, age), per-post reach and engagement.
- Constraints: hours per week, calls yes or no, income target.
- Factor scores and fit: see "Person factor sheet" and "Candidate products and fit" below.

Every extracted field keeps the quote it came from, so nothing is invented.

## Model (engine 0.7.0)

The engine is in [model/](../model/README.md). Every number it uses lives in `model/priors.py` and is listed, with its source and status, in [ASSUMPTIONS.md](ASSUMPTIONS.md). This section describes the method and leaves the numbers to that register. Input and output fields are in [model/schema.md](../model/schema.md).

No published study links creator signals to the chance of a first sale, so every weight is either sourced from a nearby question or a labelled prior. Launches are the real test: see "After launch" below.

Revenue over the first 30 days is reach x conversion x price, simulated per product. Every product becomes a trade ticket with expected revenue, median, the 10th to 90th percentile, the chance of at least one sale, creator hours, a fan chart and a `drivers` waterfall that explains its conversion rate line by line.

## Person factor sheet

Eight factors, each scored 0 to 1: expertise depth, credibility, transformation strength, reach, audience purchasing power, niche specificity, demand pull, teaching ability and capacity. Each factor carries a mean, an sd (the error bar), a source (`judged`, `computed` or both), a one-line basis, at least one verbatim quote, and an `insufficient_evidence` flag.

- The engine warns about a factor with no quote, a score outside 0 to 1, or an unknown factor name. When the profile includes the interview answers, it also checks that every quote appears in them word for word.
- Expertise depth and credibility feed the maths as evidence in the experience step (below). The other six are shown on the sheet but do not move the numbers yet.
- Fields the creator cannot supply are marked `"missing"` in `sources` and listed in the output's `missing_fields`. A real zero, such as no sales yet, is a value, not a missing field.

## Candidate products and fit

Each candidate is a card: name, format (download, course, meeting, membership, webinar, community), target segment, thesis, price and a fit score from the interview.

- **Fit score.** A number, a mean with an sd, or a list of repeated scores. It is uncertain, so every draw samples it from a beta distribution. Fit maps linearly onto a conversion multiplier around a neutral 0.5.
- **Experience moves fit.** The experience step (below) shifts each product's fit up or down, by more for formats that lean on expertise (calls and courses most, downloads least).
- **Fit shrinkage toward the candidate mean** (Smith and Winkler 2006). The highest of several noisy scores is partly luck. So each score is pulled toward the mean fit of the candidates in its format, or toward the mean of all candidates when the format group is small (neutral fit for a single candidate). The pull is k = tau^2 / (tau^2 + sd^2), where tau^2 is the true spread of fit across candidates (floored) and sd is the score's own noise. Noisier scores are pulled harder. Shrinkage is the one deliberate shrink in the model and shows as its own driver line.
- **Fit spread warning.** If the fit scores barely differ after shrinkage, the output says the ranking is driven mainly by format, price, segment and budget.

## Experience and career merging

Each experience entry (a job, a sport, a long practice) is scored for each product as relevance x seniority (O*NET job zone) x tenure (a concave curve) x recency (a half-life) x verification (claimed, linked, verified) x outcomes (quantified achievements, with counts). Entries combine per product with a saturating sum, so more experience helps with diminishing returns.

- **Career merging.** Consecutive or overlapping entries with the same topic count as one career. An analyst who became an associate has one four-year career, not two two-year ones, which the concave tenure curve would undercount. Overlaps count once and short gaps still chain. The career takes the latest role's job zone, the best verification level and the pooled outcomes. The individual entries stay in the output.
- The experience score and the interview's expertise and credibility factors are combined by precision weighting with a weak prior. The result shifts the fit score by an amount set by the format's expertise loading.

## Reach

- **Typical reach curve.** Typical views per post = 31,623 x (followers / 31,623) ^ 0.71, with no cap. The slope 0.71 is measured on 120,357 YouTube channels (YouNiverse, see Validation). The level, 1.0 views per follower at 31,623 followers, is a deliberate discount from those YouTube medians. Typical 30-day reach is this x planned promotions x the promo reach factor (how a post promoting the creator's own product does against their normal posts). Reach counts promo impressions, views summed over the promotion posts, not unique people.
- **Calibrated to Stan tier means.** The conversion prior is set against this typical reach. A per-tier adjustment is tuned so that a synthetic population of creators reproduces Stan's four tier mean revenues within tolerance (`python -m model calibrate`). Tier figures are pinned at log-midpoints and interpolated, so there is no cliff at 1K, 10K or 100K.
- **The creator's own reach.** When the profile lists enough of the person's own organic posts, a lognormal fit to their views sets reach; sponsored and immature posts are left out. Otherwise reach comes from their average views per post. The reach spread comes from how much their post views vary.
- **Segment.** A product is promoted to the whole audience, but only its target segment is in the market. Effective reach scales with the segment's share (floored, so a niche product is discounted but never zeroed).

## Conversion

- **Prior.** Stan's monthly revenue for the follower count / the $67 average sale / typical monthly reach x the tier adjustment, in purchases per viewer of the promotion posts.
- **Multipliers.** Price (an elasticity around $67, clipped to the price range Stan's data covers), format demand (from Stan's units sold by type), fit, segment, purchasing power (audience country mix) and warm network. The stack of fit, format, segment, purchasing power and warm network is clipped as a whole, so no pile of optimistic inputs can multiply the base rate without limit.
- **Own sales.** The prior is worth a fixed number of pseudo-sales. A creator with sales history gets weight n / (n + m) on their own data, where m is the prior's pseudo-viewers. Sizing the prior in sales keeps it equally informative for small and large accounts.
- **Creator heterogeneity.** Creators in one tier differ far more than one launch's noise. Every draw also draws a creator multiplier H (lognormal, mean 1), shared by all products in that draw, so products are compared for the same unknown creator. Its spread is sourced from Patreon and creator-platform earnings data. Own sales history narrows it. Because the mean is 1, the calibration to Stan's tier means holds, but the typical creator now earns below the mean, as real creators do.

## Warm network

If the profile gives the share of reach who know the person and how many contacts they can message directly:

- conversion is raised for the warm share (extrapolated from referral studies outside creator sales);
- direct outreach adds a small separate stream of expected sales, scaled per product by how well it converts.

Both have their own driver line. This is the hook for the planned vouch and trust feature.

## Ranking

- **Metric.** P(first sale): the chance of at least one sale in 30 days, because the promise is getting someone from 0 to their first sale. `ev`, `ev_per_hour` and `sharpe` are one switch away.
- **Near-tie guard.** Products within a small margin of the leader's P(first sale) count as tied and are ordered by expected revenue, so a cheap product cannot win on a gap the inputs cannot resolve. Remaining ties go to revenue per creator-hour.
- **Budget rule.** The hours budget binds first. Products whose expected creator-hours fit the 30-day budget rank ahead of every product that does not. Over-budget products rank among themselves after them and are flagged with the hours they need. Infeasible products (for example, calls when the person will not take calls) come last.

## Winner's-curse checks

The product that ranks first on noisy estimates tends to be one whose estimate came out too high (Smith and Winkler 2006). Three guards:

1. **Re-simulation.** After ranking, the top products are simulated again on an independent random stream. Those fresh figures are the headline numbers, with the selection-run figures kept next to them (`winners_curse` in the output). This removes the bias from simulation noise.
2. **Fit shrinkage** (above) guards against the bias from noisy inputs, which re-simulation cannot remove.
3. **Fit spread warning** says when the judged fits are too close to separate the products.

## Rank stability

The run perturbs the experience assumptions and reranks the products, reusing the main run's draws so only the perturbation moves the result. It varies the expertise loadings (a Dirichlet draw around their tiers), every other experience parameter including the fit shift (a uniform factor around its value), and the creator spread sigma_H over its sourced range. The ranges are in ASSUMPTIONS.md. The output (`stability`) gives the chance #1 is unchanged, the mean Kendall tau of the full ranking against the base, and, from a one-at-a-time sweep, the single parameter that flips #1 most often.

## Portfolio

Two products aimed at the same segment share reach draws, so their revenues are correlated. Pairs are ranked by a Sharpe-like ratio of revenue per creator-hour. Time is split by a halved, capped Kelly-style rule. This is a heuristic, labelled as such.

## After launch: the system keeps trading

- Thompson sampling over 2 or 3 arms (price points or hooks), starting from the launch posterior.
- Two stages: clicks per view, then purchases per click. Every sale updates the trade ticket and narrows the fan chart.
- This is the validation loop for the priors, and the "keeps going Monday" story.

## Priors and market data

- Numbers, sources and status for every parameter: [ASSUMPTIONS.md](ASSUMPTIONS.md), generated from `model/priors.py` by `python3 docs/make_assumptions.py`.
- Stan State of the Creator Economy 2026 anchors the tier revenue, prices per format and units sold. These are platform means: right-skewed and selection-biased. Show that caveat.
- Price reference points, not used by the engine: Kajabi median new digital product $179 (most common $97), Podia first course median $89, Gumroad courses about $96.
- Live market signals (YouTube Data API, search interest, Hacker News) are planned, not in the engine. If built, cache them for the demo personas and label cached values.

## Validation (what we can honestly claim)

- **Calibration.** A synthetic population per tier reproduces Stan's four tier means. The adjustment was tuned to this, so it checks the wiring only.
- **Reach against public data** ([validation/](../validation/README.md)). On 120,357 YouTube channels (YouNiverse, 2019), log views per new video rise with log subscribers at slope b = 0.71 (95% CI 0.707 to 0.720). One constant slope fits every size range, with no cap. The engine's curve sits inside the real middle 50% in all four tiers with data, at about half the median, a deliberate discount because YouTube views include the back catalogue. The engine's slope was set from this fit, so the slope match is calibration, not an independent test. Above 316K subscribers the real slope is steeper (about 0.81), so the largest accounts are slightly understated.
- **Price.** Udemy list prices cannot test the price elasticity: list price is not the selling price.
- **Rank stability.** Reported on every run (above).
- **Not validated:** conversion from a creator's audience, accounts under 1K, platforms other than YouTube, the experience weights and 1:1 pricing. Only real launches can check the ranges, and the Thompson loop is built to learn from them.

## Output screens (quant look)
- Tear sheet: handle, niche, factor bar chart with error bars (click a bar to see its quotes), audience composition, post performance sparklines.
- Trade ticket per product: thesis, segment, price, expected 30-day revenue (median and 10th to 90th), P(first sale), revenue per creator-hour, key risk.
- Fan chart: cumulative revenue day 0 to 30 at 10th, 50th, 90th percentile.
- Sensitivity slider (for example "hours per week halves") that re-ranks live.

## Screens
1. Interview.
2. Audience upload.
3. Person factor sheet.
4. Results: ideal customer card, two trade tickets, launch plan.

## Rules we must follow
- No project code before midnight Dec 5 (done).
- No personal data without permission, nothing scraped. Only the creator's own inputs and platform aggregates.
- Public repo: no secrets, keys in environment variables only.
- Submission by 5:00 PM Sunday: horizontal video (2 minutes max), public GitHub link, Built With list.

## Open questions
- Stack.
- Name.
- Demo persona: real analytics from a teammate's account, plus a tiny account to show it works at any size.
