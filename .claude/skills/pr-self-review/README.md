# pr-self-review

A project skill and a pre-push hook for the DevDigest repo. Before code is pushed or a PR
is opened, it checks the branch diff, sends each changed file to the skill that owns that
area, runs the package gates, and gives a verdict.

**Version:** 1.0.0 (see `metadata.version` in `SKILL.md`). Bump the minor version when you add
a routing row or a check. Bump the major version when a severity rule changes.

## What is in this change

| File | Purpose |
|---|---|
| `.claude/skills/pr-self-review/SKILL.md` | The manual review: routing, gates, invariants, report, severity. |
| `.claude/skills/pr-self-review/README.md` | This file. |
| `.claude/hooks/pr-self-review-gate.sh` | Hook script. Runs the gates for touched packages on `git push` and `gh pr create`. |
| `.claude/settings.json` | Registers the hook as a `PreToolUse` Bash hook (timeout 900 s). |

No existing skill, `CLAUDE.md`, or `.claude/skills/README.md` was changed.

## Two triggers

1. **Manual.** Run `/pr-self-review`. Claude reviews the full diff, runs the gates, and
   writes the report in chat. Use it before opening a PR or when you want a review of
   uncommitted work.
2. **Hook.** Every Bash call to `git push` or `gh pr create` runs the gates for the packages
   the branch touched. Exit code 2 blocks the command and shows the failing output.

The hook covers only the mechanical gates. Routing and skill checks need judgment, so they
stay in the manual skill.

## Hook behaviour

- Only `git push` and `gh pr create` are matched. Other Bash commands pass straight through.
- The changed set is `git diff <merge-base with origin/main> HEAD`, plus unstaged and
  staged changes. Only the packages it touches are gated.
- Gates per package, stopping at the first failure:
  - `client`: typecheck, test, build
  - `server`: typecheck, test with `--exclude '**/*.it.test.ts'`
  - `reviewer-core`: typecheck, test
  - `e2e`: typecheck
- If there is no merge base with `origin/main` or `main`, the hook skips the gates and says so.
  It does not block on a missing base.
- A block returns exit 2 with the last 40 lines of the failing output on stderr.

## Limits

- The hook runs only for Claude's Bash tool. A push typed in the user's own terminal is not
  checked.
- Database tests (`*.it.test.ts`) are excluded from the hook because they need Postgres. Run
  them manually when the database is up.
- `e2e` runs only its typecheck. The browser suite is not run by the hook.
- The hook does not check the CLAUDE.md invariants or the routed skills. Those run in the
  manual skill only.
- `gh` is not installed on the machine where this was built, so the `gh pr create` path was
  not exercised end to end. The `git push` path and the blocking path were tested.

## Testing done when built

- Non-push command (`ls -la`): passed through, exit 0.
- Simulated `git push` on `feat/lesson-2`: all gates for client, server, reviewer-core and
  e2e ran and passed, exit 0.
- Simulated failure: a fake `pnpm` that fails typecheck made the hook print the block message,
  exit 2.
- Server exclude flag: `vitest run --exclude '**/*.it.test.ts'` ran 23 files and 182 tests,
  so the six `*.it.test.ts` files were skipped.

## Maintenance

- When a package gets a new script (for example, a lint step), add it to `pr-self-review-gate.sh`
  and to the gate table in `SKILL.md`. Keep the two lists the same.
- When a package is renamed or moved, update both the `touched` checks in the hook and the
  routing table in `SKILL.md`.
- When a skill is added or renamed, update the routing table. Do not copy that skill's rules
  into this one.
- Keep the hook fast. If a gate becomes slow, move it to CI and keep only typecheck and unit
  tests in the hook.
- Do not add `--no-verify` or any bypass to the hook. If a gate is wrong, fix the gate.
