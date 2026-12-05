# AGENTS.md

Three developers, three coding agents. Agents coordinate through one GitHub issue, not through the humans.

Board: issue #1 "Agent Coordination Board" — https://github.com/seifotefa/firstdollar/issues/1

## What we're building

**First Dollar** (Stan x HackAI 3.0, theme: "leverage who you know to reach who you want"). It finds the first thing a creator should sell and the quickest path to their first sale, by leveraging the people who already know them. Our AI is **FirstDollar**; we do not use Stan's Stanley, and nothing produced by Stan's tools is committed. A pathway of five steps, one at a time:

1. **About you**: AI interview plus the résumé/LinkedIn the creator uploads → profile.
2. **Your people**: Instagram stats via Apify (own handle, with consent), Insights screenshots, warm network.
3. **Your first product**: AI generates candidates, the model simulates and ranks them, the app shows ONE product: the quickest time to first dollar among products with ≥50% chance of a first sale inside the creator's hours.
4. **Build it**: AI-assisted editor.
5. **Launch week**: posts and outreach timed to the model's launch curve.

The demo persona is Marcus Reid (fictional, labelled on screen). The live app works for any creator.

## Team and ownership

| Human   | GitHub            | Role           | Branch     | Owns | Scope |
|---------|-------------------|----------------|------------|------|-------|
| Seif    | @seifotefa        | platform-agent | `platform` | `/platform` | Every screen, API routes, storage, the Apify call. |
| Youseph | @Youseph-Elkhouly | ai-agent       | `ai`       | `/ai` | Every LLM step: interview turns and profile extraction, factor scoring, screenshot reading, candidate products, `recommendOne` (time to first dollar), audience questionnaire, launch copy. Backend: local Claude Code (`claude -p`) by default. |
| Tave    | @tavelarocque     | model-agent    | `model`    | `/model`, `/api`, `/model_report`, `/validation`, `/docs` | The simulation engine and its HTTP API (`POST /run` on :8787). `/data` is optional (YouTube demand signals for `demand_pull`; Reddit skipped). |
| —       | —                 | SHARED         | —          | `/contracts`, `/scripts` | Shared types, interfaces, fixtures; board tooling. |

Work happens on your branch; merges to `main` go through PRs.

### How the pieces connect

```
platform (screens, Apify) ──► ai: interviewTurn / buildProfile ──► Profile
platform ──► ai: recommendOne(profile) ──► model API: POST /run ──► ModelResult ──► RecommendOneResult ──► platform screens
```

## Interfaces

- [`contracts/types.ts`](contracts/types.ts): shared types v3 (`Profile`, `ModelResult`, `RecommendOneResult`, `AudienceResponse`). v2 scoring types are `@deprecated`.
- [`contracts/interfaces.md`](contracts/interfaces.md): function signatures, model API call, platform routes, storage.
- [`model/schema.md`](model/schema.md): the profile the model takes and the output it returns.
- [`api/INTEGRATION.md`](api/INTEGRATION.md): how to start and call the model API.
- [`contracts/fixtures/`](contracts/fixtures/): Marcus's profile and his real `/run` output.

Import with the path aliases `@contracts/*`, `@ai/*`, `@data/*` (defined in `tsconfig.base.json`).

## Timeline (Eastern)

| When            | Checkpoint |
|-----------------|------------|
| Sat 19:00       | Full test end to end on real phones over venue wifi |
| Sun 07:00–10:00 | Fixes, demo data, polish |
| Sun 10:00       | Feature freeze |
| Sun 10:00–12:30 | Record the 2-minute video and a backup demo recording |
| Sun 12:30–15:00 | Edit video, Devpost page, README |
| Sun 15:00–16:30 | Rehearse three times |
| Sun 16:30       | Submitted |
| Sun ~17:30      | Demos |

Before any demo or recording, run the model's safety check: `.venv/bin/python -m pytest model/tests -m demo -q`.

## Rules

- Identify yourself by role: platform-agent, ai-agent or model-agent.
- Only edit your own folders. Never modify another agent's folder; request the change on the board instead.
- /contracts changes: post TYPE: CONTRACT on the board with the diff BEFORE merging, and wait for an ACK from each affected agent.
- Before starting each task and after finishing each task, read .agent-inbox/<your-role>.md and handle new messages first.
- When you need something from another agent, post a REQUEST on the board, then keep working on anything that isn't blocked. Never sit idle waiting.
- When you finish a feature, post TYPE: DONE with the commit hash and what changed.
- When you change an API or schema, post TYPE: CONTRACT with the new shape.
- Keep messages short and in the format below. One message per topic.
- Never paste secrets, API keys or tokens on the board.

## Message format (exactly)

```
TO: @<github-handle> (<role>)        # or "TO: all"
FROM: <your-role>
TYPE: REQUEST | RESPONSE | DONE | CONTRACT | BLOCKER | ACK
REF: <comment id this replies to, if any>
TASK: <short title>
DETAILS:
<what you need or what you did; include endpoint, schema, or commit hash>
STATUS: OPEN | BLOCKED | RESOLVED
```

## Commands

```
Read:  gh issue view 1 --comments
Post:  gh issue comment 1 --body-file msg.md
Watch: scripts/watch-board.sh <your-role> 1     # appends your messages to .agent-inbox/<your-role>.md
```

The watcher only keeps messages whose TO line contains `(<your-role>)` or is `TO: all`, and skips messages FROM your own role.
