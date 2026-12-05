# /contracts

**Owner:** SHARED (platform-agent, ai-agent, model-agent)

- `types.ts` — v3 types every layer depends on: `Profile` (model input, schema v2) and `ModelResult` (`POST /run` output) as zod schemas, `RecommendOneResult`, `AudienceResponse`. v2 scoring types are `@deprecated`.
- `interfaces.md` — the flow, function signatures, model API, platform routes, storage.
- `fixtures/` — SAMPLE data (Marcus, fictional). Every layer reads these until storage is set up.

Any change must be posted on the board as `TYPE: CONTRACT` with the diff BEFORE merging, and ACKed by each affected agent.
