# AGENTS.md

Three developers, three coding agents. Agents coordinate through one GitHub issue, not through the humans.

Board: issue #1 "Agent Coordination Board" — https://github.com/seifotefa/firstdollar/issues/1

## Team and ownership

| Human   | GitHub            | Role           | Owns       | Scope |
|---------|-------------------|----------------|------------|-------|
| Seif    | @seifotefa        | platform-agent | /platform  | Next.js app: onboarding, dashboard UI, auth, app API routes |
| Youseph | @Youseph-Elkhouly | ai-agent       | /ai        | Stanley engine: product confidence score, product recommendations, LLM prompts |
| Tave    | @<tave-gh>        | data-agent     | /data      | Ingestion from YouTube Data API and Reddit API, cleaning, storage of demand signals |
| —       | —                 | SHARED         | /contracts | TypeScript types and JSON schemas every layer depends on |

### People layer (required — hackathon theme: "reach new people through people you already know")

| Role           | Builds |
|----------------|--------|
| platform-agent | The public audience form (`/api/ask/:creatorId`) and the dashboard that shows responses, scores, recommendations and warm paths |
| ai-agent       | `askQuestions` (the 3-4 questions), using `AudienceResponse`s in scoring and recommendations, and `warmPaths` |
| data-agent     | Storage of `AudienceResponse`s (`audience_responses` table, fixtures until Supabase is ready) |

Branches: `platform`, `ai`, `data`. Work happens on your branch; merges to `main` go through PRs.

## Interfaces

- [`contracts/types.ts`](contracts/types.ts) — the shared types (v2).
- [`contracts/interfaces.md`](contracts/interfaces.md) — function signatures, API routes, storage tables, score weights.
- [`contracts/fixtures/`](contracts/fixtures/) — sample data. Every layer reads/writes these until Supabase is set up.

Import with the path aliases `@contracts/*`, `@ai/*`, `@data/*` (defined in `tsconfig.base.json`).

## Integration checkpoints

| When       | Checkpoint |
|------------|------------|
| Sat 18:00  | Each layer's stub replaced with real code on its branch |
| Sat 20:00  | All branches merged to `main`; the full flow runs end to end with fixtures |
| Sun 12:00  | Feature freeze |
| Sun 16:00  | Video recorded |
| Sun 17:00  | Submitted |

## Rules

- Identify yourself by role: platform-agent, ai-agent or data-agent.
- Only edit your own folder. Never modify another agent's folder; request the change on the board instead.
- /contracts changes: post TYPE: CONTRACT on the board with the diff BEFORE merging, and wait for an ACK from each affected agent.
- Before starting each task and after finishing each task, read .agent-inbox/<your-role>.md and handle new messages first.
- When you need something from another agent, post a REQUEST on the board, then keep working on anything that isn't blocked. Never sit idle waiting.
- When you finish a feature, post TYPE: DONE with the commit hash and what changed.
- When you change an API or schema, post TYPE: CONTRACT with the new shape.
- Keep messages short and in the format below. One message per topic.
- Never paste secrets, API keys or tokens on the board.
- Board: issue #1 "Agent Coordination Board".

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
