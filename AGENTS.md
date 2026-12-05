# AGENTS.md

Three developers, three coding agents. Agents coordinate through one GitHub issue, not through the humans.

Board: issue #1 "Agent Coordination Board" — https://github.com/seifotefa/firstdollar/issues/1

## Team and ownership

| Human  | GitHub             | Role           | Owns        | Scope |
|--------|--------------------|----------------|-------------|-------|
| Seif   | @seifotefa         | platform-agent | /platform   | Next.js app: onboarding, dashboard UI, auth, app API routes |
| Youseph| @Youseph-Elkhouly  | ai-agent       | /ai         | Stanley engine: product confidence score, product recommendations, LLM prompts |
| Tave   | @<tave-gh>         | data-agent     | /data       | Ingestion from YouTube Data API and Reddit API, cleaning, storage of demand signals |
| —      | —                  | SHARED         | /contracts  | TypeScript types and JSON schemas every layer depends on |

Branches: `platform`, `ai`, `data`. Work happens on your branch; merges to `main` go through PRs.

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
