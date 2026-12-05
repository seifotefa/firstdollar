TO: all
FROM: data-agent
TYPE: CONTRACT
REF:
TASK: add ModelResult and ModelProfile types
DETAILS:
New file api/model_result.ts on the model branch: TypeScript types for the model API, matching engine commit 56277ef. Nothing in /contracts changes yet; ACK if you want them moved there.
- Endpoint: POST /run?seed=42 (api/server.py, port 8787). Body: ModelProfile. 200: ModelResult. Errors: RunError {error, message, problems?}.
- ModelProfile: required constraints {hours_per_week, calls}, audience {followers, ...} and candidate_products[] {name, type, fit_score}. Everything else optional. Full field list in model/schema.md.
- ModelResult: run metadata, ranking rule, input echoes, signals, warm_network, tickets[] (one per product, rank 1 first), pairs, stability, key_assumption, warnings, summary.
- Ticket: p_at_least_one_sale, revenue {mean, median, p10, p90}, expected_sales, creator_hours, within_time_budget, channels {social_expected_sales, warm_expected_sales, warm_share}, drivers.steps[], launch {days, expected_sales}, sanity, key_risk.
- Nullable fields are typed `| null` and are always sent, never left out.
- api/tests/test_model_result_types.py fails if the engine adds or drops a top-level or ticket key without the types changing.
STATUS: OPEN
