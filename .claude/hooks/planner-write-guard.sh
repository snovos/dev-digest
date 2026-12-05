#!/usr/bin/env bash
# PreToolUse hook for the `planner` subagent (Write|Edit).
# The planner may only write feature specs: client/specs, server/specs or reviewer-core/specs
# (*.md). Plans are returned in its reply, never saved. e2e/specs holds test flows, not specs.
# Exit 2 = block the tool call; stderr is shown to the agent.
set -uo pipefail

input="$(cat)"
file="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
rel="${file#"$root"/}"

case "$rel" in
  *..*) ;;  # no path traversal
  client/specs/*.md | server/specs/*.md | reviewer-core/specs/*.md)
    # one level only: no nested folders under specs/
    case "${rel#*/specs/}" in */*) ;; *) exit 0 ;; esac ;;
esac

echo "planner-write-guard: the planner may only write feature specs (client|server|reviewer-core)/specs/*.md (got: ${file:-<none>}). Return the plan in your reply instead of saving it." >&2
exit 2
