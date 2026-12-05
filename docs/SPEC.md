# Spec

Status: draft, Sat Dec 5 morning, model sections filled from research at about 10 AM. Change freely; this is the team's shared source of truth.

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
- Factor loadings (0 to 1): to be defined from the research.

Every extracted field keeps the quote it came from, so nothing is invented.

## Person factor sheet (the dataset, quant view)
The person is an asset. Every factor is 0 to 1, comes with an error bar, and links to the interview quotes behind it.
1. Expertise depth: proficiency x log(years) x evidence weight over the top 5 skills.
2. Credibility: share of claims backed by evidence (self-claim 0.3, project or outcome 0.7, third-party proof 1.0).
3. Transformation strength: distance from before to after, times how measurable and repeatable it is.
4. Reach: log(followers) + log(median views per post), from the uploaded analytics.
5. Audience purchasing power: seniority mix of the audience (and later a wage proxy by job title).
6. Niche specificity: 1 minus the normalized entropy of the audience mix and topic mix.
7. Demand pull: size and consistency of the biggest cluster of "what people ask me".
8. Teaching ability and capacity: teaching evidence, save and comment rate on educational posts, hours per week.

How the AI fills it reliably:
- Structured output where every score must cite a verbatim quote; code checks the quote really appears in the transcript, otherwise the score is dropped.
- Anchored rubrics: each level has a written description.
- 5 samples per score: median shown, spread shown as the error bar.
- "Insufficient evidence" is allowed and shrinks the score toward a prior instead of guessing.
- Uploaded analytics always override self-reported numbers.
- Optional: map skills and jobs to O*NET or ESCO codes (both free downloads) so profiles are comparable.

## Candidate products and fit
- Each candidate is a short card: format (download, course, meeting, membership, webinar, community), topic, buyer segment, promise, price.
- Product exposure matrix: each format needs different factors. A 1:1 call needs credibility and little reach; a course needs reach and teaching; a community needs niche specificity and demand pull.
- Fit = person factor loadings dotted with the format's requirements, times topic fit from the interview.

## Revenue model (the "trade")
Revenue over the first 30 days R = reach x conversion x price.
- Reach: lognormal around average views per post x planned promotions (default 6) x overlap discount (default 0.6). Spread from how much the person's post views vary.
- Conversion: prior backed out of Stan's tier data (tier monthly sales / $67 average sale, divided by an assumed monthly reach for that tier), adjusted for price (higher price converts less, an assumption) and for fit.
- Empirical Bayes shrinkage: the prior is worth m pseudo-viewers (default 2,000). Weight on the person's own data = n / (n + m). A new creator is mostly prior; an established one mostly speaks for themselves.
- Price: Stan's average per sale for the format, checked against Kajabi, Podia and Gumroad price bands. Meetings are capped by hours per week.
- Monte Carlo, used honestly: 10,000 draws per product (reach, conversion, Poisson sales, times price). Report median, 10th to 90th percentile, expected value and P(at least one sale). These are the model's beliefs until real launches check them; say so on screen.
- Portfolio: two products aimed at the same segment share reach draws, so their revenues are correlated. Rank pairs by a Sharpe-like ratio (expected revenue per creator-hour over its spread). Time split by a halved, capped Kelly-style rule. A heuristic, labelled as such.

## After launch: the system keeps trading
- Thompson sampling over 2 or 3 arms (price points or hooks), starting from the launch posterior.
- Two stages: clicks per view, then purchases per click. Every sale updates the trade ticket and narrows the fan chart.
- This is the "keeps going Monday" story.

## Priors and market data
Hardcoded (never goes down):
- Stan State of the Creator Economy 2026: average monthly sales by follower tier $89 (under 1K), $273 (1K to 10K), $666 (10K to 100K), $1,378 (100K+); average per sale: meeting $191, course $96, webinar $68, membership $61, download $51, community $33; overall $67. Platform means, right-skewed and selection-biased: show that caveat.
- Kajabi: median new digital product $179, most common $97. Podia: first course median $89. Gumroad dataset: courses about $96; the $30 to $49 band converts best.
Live signals (with cached fallback):
1. YouTube Data API: result counts and median views of the top 10 videos per topic, as demand and competition. About 10 minutes to set up, 100 searches a day.
2. Search interest through SerpApi (free 250 a month) or DataForSEO, if someone signs up.
3. Hacker News Algolia (no key) for tech niches only.
Skip: Reddit API (approval takes weeks), pytrends (dead), Keyword Planner, anything that scrapes storefronts.
Fallback: pre-run every signal for the demo personas, save as JSON with a fetched_at time, serve the cached copy after a 3-second timeout and label it "cached".

## Validation (what we can honestly claim)
- Calibration: simulate synthetic creators per tier and check average revenue matches Stan's four tier numbers. This checks the wiring only.
- Ablations: remove the analytics upload, remove the interview fit, flatten the price effect; show which picks change.
- Stability across random seeds and when m is halved or doubled.
- Optional mini backtest: 10 to 20 public creators whose best seller is visible; how often is it in our top two. Sanity check only.
- Not provable this weekend: whether the 80% intervals hold. Say so.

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
