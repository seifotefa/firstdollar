# Fixtures — SAMPLE DATA

Everything in this folder is made-up sample data for development and demos. IDs start with `sample-`, titles start with `[SAMPLE]`, and URLs are placeholders. None of it is real.

| File | Type | Contents |
|------|------|----------|
| `signals.json` | `Signal[]` | 20 signals for niche "landing a tech internship" (YouTube, Reddit, competitor) |
| `creator.json` | `CreatorProfile` | "Demo Creator", 10,000 followers, "Resume Guide" $29 with 10 sales |
| `responses.json` | `AudienceResponse[]` | 12 responses (follower / buyer / friend), all `consent: true` |
| `expected-score.json` | `ProductScore` | Target shape for scoring the demo product |

Until Supabase is set up, every layer reads and writes these files.
