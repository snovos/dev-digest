#!/usr/bin/env bash
# PreToolUse hook (Bash) for read-only subagents.
#   readonly-bash-guard.sh          -> read-only git/ls/wc only
#   readonly-bash-guard.sh --gates  -> also package typecheck/test gates and `docker info`
# A command passes only if it is ONE allowed command, optionally piped into
# head|tail|grep|wc|sort|uniq. Anything not explicitly allowed is blocked.
# Exit 2 = block the tool call; stderr is shown to the agent.
set -uo pipefail

gates=0
[ "${1:-}" = "--gates" ] && gates=1

input="$(cat)"
cmd="$(printf '%s' "$input" | jq -r '.tool_input.command // empty')"

deny() {
  echo "readonly-bash-guard: $1 (got: ${cmd:-<none>})." >&2
  if [ "$gates" = 1 ]; then
    echo "Allowed: git log|show|diff|blame|status|ls-files|grep|rev-parse|merge-base, ls, wc, pnpm --dir <client|server|reviewer-core> typecheck|test|exec vitest run ..., pnpm --dir e2e typecheck, docker info; optionally piped into head|tail|grep|wc|sort|uniq." >&2
  else
    echo "Allowed: git log|show|diff|blame|status|ls-files|grep|rev-parse|merge-base, ls, wc; optionally piped into head|tail|grep|wc|sort|uniq." >&2
  fi
  echo "Run one command per call. Use 'pnpm --dir <pkg> ...' instead of 'cd <pkg> && ...', and the Read/Grep/Glob tools instead of cat/find." >&2
  exit 2
}

[ -n "$cmd" ] || deny "empty command"

# One line only: a newline is a command separator.
nl=$'\n'; cr=$'\r'
case "$cmd" in *"$nl"* | *"$cr"*) deny "multi-line commands are not allowed" ;; esac

# Chaining, substitution and redirection. 2>&1 is the only redirect allowed.
case "$cmd" in
  *';'* | *'&&'* | *'||'* | *'`'* | *'$('* | *'${'*) deny "command chaining or substitution is not allowed" ;;
esac
stripped="${cmd//2>&1/}"
case "$stripped" in
  *'>'* | *'<'*) deny "redirection is not allowed" ;;
  *'&'*) deny "background jobs are not allowed" ;;
esac

trim() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# Split on '|'. (A quoted '|' inside an argument is also split, which blocks it; that is intended.)
IFS='|' read -ra segs <<< "$stripped"
[ "${#segs[@]}" -ge 1 ] || deny "empty command"

check_main() {
  local seg="$1" w
  local -a a
  read -ra a <<< "$seg"
  [ "${#a[@]}" -ge 1 ] || deny "empty command"

  case "${a[0]}" in
    git)
      # Subcommand must come directly after 'git': no -c, -C, --exec-path, --git-dir etc.
      case "${a[1]:-}" in
        log | show | diff | blame | status | ls-files | grep | rev-parse | merge-base) ;;
        *) deny "git '${a[1]:-}' is not an allowed read-only subcommand (git options before the subcommand are not allowed either)" ;;
      esac
      for w in "${a[@]:2}"; do
        case "$w" in
          --output | --output=*) deny "git --output writes files" ;;
          -O* | --open-files-in-pager*) deny "git grep -O runs a pager command" ;;
          --ext-diff | --textconv) deny "external diff/textconv drivers run commands" ;;
        esac
      done
      return 0 ;;
    ls | wc) return 0 ;;
  esac

  if [ "$gates" = 1 ]; then
    case "${a[0]}" in
      docker)
        [ "${#a[@]}" -eq 2 ] && [ "${a[1]}" = info ] && return 0
        deny "only 'docker info' is allowed" ;;
      pnpm)
        [ "${a[1]:-}" = "--dir" ] || deny "pnpm must start with 'pnpm --dir <pkg>'"
        local pkg="${a[2]:-}" sub="${a[3]:-}"
        case "$pkg" in
          client | server | reviewer-core | e2e) ;;
          *) deny "unknown package '$pkg'" ;;
        esac
        for w in "${a[@]:4}"; do
          case "$w" in
            --outputFile* | -u | --update | --watch | -w) deny "'$w' writes files or does not exit" ;;
          esac
        done
        case "$sub" in
          typecheck) return 0 ;;
          test)
            [ "$pkg" = e2e ] && deny "the e2e browser suite is not a gate for this agent; use 'pnpm --dir e2e typecheck'"
            return 0 ;;
          exec)
            [ "$pkg" = e2e ] && deny "no vitest in e2e"
            [ "${a[4]:-}" = vitest ] && [ "${a[5]:-}" = run ] && return 0
            deny "only 'pnpm --dir <pkg> exec vitest run ...' is allowed" ;;
          *) deny "pnpm '$sub' is not an allowed gate (no build, db:*, install, dev, e2e:hermetic)" ;;
        esac ;;
    esac
  fi

  deny "'${a[0]}' is not an allowed command"
}

check_pipe() {
  local seg="$1" w
  local -a a
  read -ra a <<< "$seg"
  [ "${#a[@]}" -ge 1 ] || deny "empty pipe segment"
  case "${a[0]}" in
    head | tail | grep | wc) ;;
    sort)
      for w in "${a[@]:1}"; do
        case "$w" in -o* | --output*) deny "sort -o writes files" ;; esac
      done ;;
    uniq)
      for w in "${a[@]:1}"; do
        case "$w" in -*) ;; *) deny "uniq with a file argument can write files" ;; esac
      done ;;
    *) deny "pipe into '${a[0]}' is not allowed (only head|tail|grep|wc|sort|uniq)" ;;
  esac
}

check_main "$(trim "${segs[0]}")"
i=1
while [ "$i" -lt "${#segs[@]}" ]; do
  check_pipe "$(trim "${segs[$i]}")"
  i=$((i + 1))
done
# Trailing '|' leaves no segment after it: block.
case "$(trim "$stripped")" in *'|') deny "dangling pipe" ;; esac

exit 0
