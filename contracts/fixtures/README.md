# Fixtures — SAMPLE DATA

Made-up sample data for development and demos. None of it is real.

| File | Type | Contents |
|------|------|----------|
| `marcus.profile.json` | `Profile` | Marcus Reid, a fictional M&A associate and amateur physique competitor. Copy of `model/examples/marcus_banker_bb.json`. |
| `marcus.run.json` | `ModelResult` | The real `POST /run?seed=42&rank_by=p_sale` output for that profile (engine 0.7.0). |
| `responses.json` | `AudienceResponse[]` | 12 audience answers (follower / buyer / friend), all `consent: true`. |

**Deprecated** (v2 scoring, still imported by the `ai` and `data` stubs; deleted with the v2 types once all agents ACK): `creator.json`, `signals.json`, `expected-score.json`. Don't build on them.

Regenerate `marcus.run.json` after an engine change:

```bash
.venv/bin/python -m api.server --port 8787 &
curl -s -X POST --data-binary @contracts/fixtures/marcus.profile.json \
  "localhost:8787/run?seed=42&rank_by=p_sale" | python3 -m json.tool --indent 2 > contracts/fixtures/marcus.run.json
```

Marcus is fictional and must be labelled as such on screen.
