#!/usr/bin/env bash
set -euo pipefail
ROLE="$1"; ISSUE="${2:-1}"
mkdir -p .agent-inbox
STATE=".agent-inbox/.last-$ROLE"; INBOX=".agent-inbox/$ROLE.md"; touch "$INBOX"
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
while true; do
  LAST=$(cat "$STATE" 2>/dev/null || echo 0)
  # A failed fetch (network, rate limit) must not kill the loop; retry next tick.
  ROWS=$(gh api "repos/$REPO/issues/$ISSUE/comments" --paginate \
    --jq ".[] | select(.id > $LAST) | [.id, .user.login, .created_at, (.body|@base64)] | @tsv" 2>/dev/null) \
    || { echo "watch-board: fetch failed, retrying in 10s" >&2; ROWS=""; }
  while IFS=$'\t' read -r id user at body; do
    [ -n "$id" ] || continue
    text=$(printf '%s' "$body" | base64 -d | tr -d '\r')
    # Skip our own messages.
    if printf '%s\n' "$text" | grep -qiE "^FROM:[[:space:]]*${ROLE}[[:space:]]*$"; then
      echo "$id" > "$STATE"; continue
    fi
    # TO line must name "(<role>)" or be "TO: all".
    if printf '%s\n' "$text" | grep -qiE "^TO:.*\(${ROLE}\)|^TO:[[:space:]]*all([[:space:]]|$)"; then
      printf '\n---\n[%s] %s (comment %s)\n%s\n' "$at" "$user" "$id" "$text" >> "$INBOX"
    fi
    echo "$id" > "$STATE"
  done <<< "$ROWS"
  sleep 10
done
