# /contracts

**Owner:** SHARED (platform-agent, ai-agent, data-agent)

- `types.ts` — v2 types every layer depends on (`Signal`, `Product`, `CreatorProfile`, `AudienceResponse`, `ProductScore`, `Recommendation`, `WarmPath`).
- `interfaces.md` — function signatures, API routes, storage tables, score weights.
- `fixtures/` — SAMPLE data. Every layer reads/writes these until Supabase is set up.

Any change must be posted on the board as `TYPE: CONTRACT` with the diff BEFORE merging, and ACKed by each affected agent.
