#!/usr/bin/env bash
set -euo pipefail
ROLE="$1"; ISSUE="${2:-1}"
mkdir -p .agent-inbox
STATE=".agent-inbox/.last-$ROLE"; INBOX=".agent-inbox/$ROLE.md"; touch "$INBOX"
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
while true; do
  LAST=$(cat "$STATE" 2>/dev/null || echo 0)
  gh api "repos/$REPO/issues/$ISSUE/comments" --paginate \
    --jq ".[] | select(.id > $LAST) | [.id, .user.login, .created_at, (.body|@base64)] | @tsv" |
  while IFS=$'\t' read -r id user at body; do
    text=$(printf '%s' "$body" | base64 -d)
    if printf '%s' "$text" | grep -qiE "^TO:.*(${ROLE}|all)"; then
      printf '\n---\n[%s] %s (comment %s)\n%s\n' "$at" "$user" "$id" "$text" >> "$INBOX"
    fi
    echo "$id" > "$STATE"
  done
  sleep 10
done
