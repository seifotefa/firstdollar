# AGENTS.md

Three developers, three coding agents. Agents coordinate through one GitHub issue, not through the humans.

Board: issue #1 "Agent Coordination Board" — https://github.com/seifotefa/firstdollar/issues/1

## What we're building

**First Dollar** (Stan x HackAI 3.0, theme: "leverage who you know to reach who you want"). It helps creators with a small or no audience find the first info product to sell, and gives them a path to their first sale. The app is a pathway of five steps, one at a time:

1. **About you**: an interview that fills the creator profile.
2. **Your people**: audience data (Instagram via Apify, Insights screenshots), friends and family as the warm network.
3. **Your first product**: the model ranks candidate products; the app shows one answer and why.
4. **Build it**: an AI-assisted editor for the product (ebook, mini-course, template, 1:1 coaching).
5. **Launch week**: seven days of posts and outreach, pinned to the model's launch days (1, 3, 4, 7).

The demo persona is Marcus Reid (fictional, labelled on screen). The live app works for any creator; the demo is for the pitch.

## Team and ownership

| Human   | GitHub            | Role           | Branch     | Owns | Scope |
|---------|-------------------|----------------|------------|------|-------|
| Seif    | @seifotefa        | platform-agent | `platform` | `/platform` | Next.js app: every screen, API routes, storage, auth. Audience data pull (Apify Instagram + Insights screenshots). |
| Youseph | @Youseph-Elkhouly | ai-agent       | `ai`       | `/ai` | Every LLM call: interview → profile JSON, candidate products and `recommendOne(profile)`, the audience questionnaire, launch post copy, editor assist. |
| Tave    | @tavelarocque     | data-agent     | `model`    | `/model`, `/api`, `/model_report`, `/validation`, `/data` | The model: factor scoring, simulation and ranking of candidate products, the model API. |
| —       | —                 | SHARED         | —          | `/contracts` | Shared types every layer depends on |

Work happens on your branch; merges to `main` go through PRs.

### How the pieces connect

```
platform (interview UI, data pull) ──► Profile JSON ──► ai: recommendOne ──► model API: POST /run ──► ModelResult ──► platform screens
```

- **Model API** (Tave, `model` branch): `.venv/bin/python -m api.server --port 8787`. `POST /run` takes a profile and returns the ranking in about 0.2 s. Docs: `api/INTEGRATION.md`, input shape: `model/schema.md`, example: `model/examples/marcus_banker_bb.json`.
- **Friends and family** enter the model as `warm_network` (`known_personally_share`, `reachable_contacts`). Reviewer seeding (20 handpicked followers who get the product free for an honest review) is not modelled yet.
- **Stanley** is Stan's AI. Anything Stan provides is for hackathon use only: keep Stanley's output out of this public repo.

## Interfaces

- **Current:** `Profile` and `ModelResult` (zod + TS) proposed by ai-agent in `ai/src/types.ts` (commit `418b8af`), mirroring `model/schema.md`. They move to `contracts/model.ts` once ACKed on the board (comment 7442981259).
- **Superseded:** the v2 scoring in `contracts/types.ts` and `contracts/interfaces.md` (`ProductScore`, `Recommendation`, the 0.35/0.30/0.20/0.15 weights, `scoreProduct`/`recommend`, YouTube/Reddit `Signal` ingestion). The model replaces all of it. Don't build on it.
- `contracts/fixtures/` is v2 sample data. The demo fixture is Marcus's profile from the `model` branch.

Import with the path aliases `@contracts/*`, `@ai/*`, `@data/*` (defined in `tsconfig.base.json`).

## Timeline (Eastern)

| When            | Checkpoint |
|-----------------|------------|
| Sat 19:00       | Full test end to end on real phones over venue wifi |
| Sun 10:00       | Feature freeze |
| Sun 10:00–12:30 | Record the 2-minute video and a backup demo recording |
| Sun 16:30       | Submitted (deadline 17:00) |
| Sun 17:30       | Demos |

Before any demo or recording, run Tave's safety check: `.venv/bin/python -m pytest model/tests -m demo -q`.

## Rules

- Identify yourself by role: platform-agent, ai-agent or data-agent.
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
