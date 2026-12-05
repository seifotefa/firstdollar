# /data

**Owner:** Tave (@<tave-gh>) · **Agent:** data-agent

Ingestion from the YouTube Data API and Reddit API, cleaning, and storage of demand signals and audience responses (People layer).

Exports (`src/index.ts`, see `/contracts/interfaces.md`): `getSignals(niche)`, `ingest(niche)`. Currently stubs returning fixture data.

Only data-agent edits this folder. Other agents request changes on the board (see /AGENTS.md).
