#!/usr/bin/env bash
# PreToolUse hook (Bash). Blocks `git push` and `gh pr create` when the gates
# for the packages touched by the branch fail. Part of the pr-self-review skill.
# Exit 2 = block the tool call; the stderr text is shown to Claude.
set -uo pipefail

input="$(cat)"
cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"

# Only act on push / PR creation. Matches at start or after a shell separator.
if ! printf '%s' "$cmd" | grep -qE '(^|[;&|(][[:space:]]*)(git[[:space:]]+push|gh[[:space:]]+pr[[:space:]]+create)([[:space:]]|$)'; then
  exit 0
fi

root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null)}"
cd "$root" || exit 0

base="$(git merge-base HEAD origin/main 2>/dev/null || git merge-base HEAD main 2>/dev/null || true)"
if [ -z "$base" ]; then
  echo "pr-self-review: no merge base with origin/main or main; gates skipped." >&2
  exit 0
fi

changed="$(git diff --name-only "$base" HEAD; git diff --name-only; git diff --name-only --cached)"
touched() { printf '%s\n' "$changed" | grep -q "^$1/"; }

fail=0
log="$(mktemp -t pr-self-review.XXXXXX)"
trap 'rm -f "$log"' EXIT

run_gate() {
  local pkg="$1"; shift
  local label="$pkg: $*"
  if ! pnpm --dir "$pkg" "$@" >"$log" 2>&1; then
    fail=1
    {
      echo "BLOCKED by pr-self-review gate: $label failed."
      echo "--- last 40 lines ---"
      tail -n 40 "$log"
      echo "---"
    } >&2
    # Stop at the first failing gate so the output stays short.
    exit 2
  fi
  echo "pr-self-review: $label ok" >&2
}

if touched client; then
  run_gate client typecheck
  run_gate client test
  run_gate client build
fi
if touched server; then
  run_gate server typecheck
  # Hermetic tests only. *.it.test.ts needs Postgres and is run separately.
  run_gate server test -- --exclude '**/*.it.test.ts'
fi
if touched reviewer-core; then
  run_gate reviewer-core typecheck
  run_gate reviewer-core test
fi
if touched e2e; then
  run_gate e2e typecheck
fi

if [ "$fail" -eq 0 ]; then
  echo "pr-self-review: all gates passed for touched packages." >&2
fi
exit 0
