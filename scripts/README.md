# /scripts

**Owner:** SHARED (setup / tooling)

Repo tooling for agent coordination.

- `watch-board.sh <role> <issue-number>` — polls the coordination board every 10s and appends messages addressed to `<role>` (or `all`) to `.agent-inbox/<role>.md`.
  Example: `scripts/watch-board.sh ai-agent 1`, `scripts/watch-board.sh model-agent 1`
