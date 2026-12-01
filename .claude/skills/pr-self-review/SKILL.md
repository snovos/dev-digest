---
name: pr-self-review
description: Self-review of the current branch diff before pushing or opening a PR in the DevDigest repo. Use when the user runs /pr-self-review, asks to review changes before git push or gh pr create, or says self-review, ready to push, or check my changes. Routes each changed file to the skill that owns its area, runs the package gates, checks the CLAUDE.md invariants, and returns a verdict. Security is not covered here; it runs separately.
metadata:
  version: "1.0.0"
---

# PR self-review

Run this before `git push` or `gh pr create`. It checks the branch diff against
`origin/main`, sends each changed file to the skill that owns it, and ends with a verdict.

**Two triggers:**
- Manual: `/pr-self-review`.
- Hook: `.claude/hooks/pr-self-review-gate.sh` runs the mechanical gates on every Bash
  `git push` or `gh pr create`, and blocks the command if a gate fails. The hook does not
  do the review in this file; that part is manual.

This skill does not restate the rules of the other skills. It names them and points at them.

## Step 1: collect the diff

```bash
base=$(git merge-base HEAD origin/main)
git diff --name-status "$base" HEAD   # committed
git status --short                    # staged, unstaged, untracked
```

Include uncommitted changes, because they will be pushed with the next commit. List every
changed path and group them by package (`client/`, `server/`, `reviewer-core/`, `e2e/`,
`.claude/`, docs).

## Step 2: route each file

A file can match several rows. Record the mapping. Each skill runs on the changed hunks
only, not on whole files.

| Changed files | Skills that must run |
|---|---|
| `client/src/app/**` | `next-best-practices`, `react-best-practices`, `frontend-architecture` |
| `client/src/components/**`, `client/src/lib/**` | `react-best-practices`, `frontend-architecture` |
| `client/src/**/*.test.tsx` | `react-testing-library` |
| `server/src/modules/**`, `server/src/platform/**`, `server/src/adapters/**`, `server/src/db/**` (non-migration) | `onion-architecture-backend` |
| `server/src/**/routes.ts`, `server/src/app.ts`, `server/src/server.ts` | `fastify-best-practices` |
| `server/src/**/repository.ts`, query code in `server/src/db/**` | `drizzle-orm-patterns` |
| `server/src/db/schema/*.ts` | `postgresql-table-design` |
| Any changed file containing `z.object` or `safeParse` | `zod` |
| `reviewer-core/**` | CLAUDE.md invariants only (no skill owns it) |
| `e2e/**` | Not reviewed by a skill. Report as "not reviewed". |

Not run: `engineering-insights` (a session rule, not a diff check) and `mermaid-diagram`.
`security` is not run here; the separate security run covers it.

**Overrides to apply, not the generic advice:**
- `onion-architecture-backend` §0 overrides `fastify-best-practices` on DI and repository access.
- `frontend-architecture` overrides `react-best-practices` on shared utilities: they go in
  `src/lib/`, not `utils/`.

**Skip these paths:** `server/src/db/migrations/**`. Do not review or edit them. Check only
that the migration was produced by `pnpm db:generate` and is not hand-written (CLAUDE.md).

## Step 3: run the gates

Run the same gates the hook runs, so the report matches what the push will see. Use the
scripts each `package.json` defines.

| Package (if touched) | Command |
|---|---|
| `client/` | `pnpm --dir client typecheck`, `test`, `build` |
| `server/` | `pnpm --dir server typecheck`, `pnpm --dir server test -- --exclude '**/*.it.test.ts'` |
| `reviewer-core/` | `pnpm --dir reviewer-core typecheck`, `test` |
| `e2e/` | `pnpm --dir e2e typecheck` (the browser suite is not run here) |

`*.it.test.ts` files need Postgres. Run them only if the database is up, and report that
they were run or not run. Never claim a pass that did not happen.

## Step 4: check the CLAUDE.md invariants on changed hunks

- Grounding gate (`reviewer-core/src/grounding.ts`) is not bypassed. Every finding must
  still cite a line that exists in the diff.
- Scores are recomputed from surviving findings. No code trusts the model's self-reported score.
- No keyword or denylist injection filter is added. Untrusted PR content stays wrapped as data.
- Secrets go only through `SecretsProvider`. None are added to git, the database, or `AppConfig`.
- New DB-backed tests are named `*.it.test.ts`. Everything else is hermetic.
- Vendored copies stay in sync: if `server/src/vendor/shared` changed, the matching change is
  in `client/src/vendor/shared`, and the same for `client/src/vendor/ui`.
- No migration SQL, `meta/_journal.json`, or snapshot is hand-written or edited.
- No `docker compose down -v` in scripts or docs.

## Step 5: apply each triggered skill

For each row in step 2, open that skill's own checklist and check the changed hunks against
it. Quote the rule you are applying. Do not work from memory of the rule.

## Step 6: report

```
## Coverage
| Files | Skill | Status |
|---|---|---|
| client/src/components/AgentCard/** | react-best-practices | ran |
| server/src/db/migrations/** | (skipped by rule) | n/a |

## Gates
| Package | Command | Result |
|---|---|---|

## Findings
| Severity | File:line | Source | Defect | Fix |
|---|---|---|---|---|

## Verdict
READY TO PUSH | BLOCKED: <n> critical
```

**Severity**
- **Critical:** failing typecheck, test, or build; an invariant breach from step 4; a
  hand-edited migration; vendored contract drift that changes behaviour; a triggered skill
  marked "not run" with no valid reason. Any Critical means **BLOCKED**.
- **Major:** an architecture rule break (import direction, business logic in a page, a
  Fastify route reaching a repository), a new component or route without a test, a hard-coded
  UI string, missing error handling at a boundary. Listed, does not block.
- **Minor / Nit:** naming, style. Listed only.

## Blocking

- A Critical finding means the verdict is **BLOCKED**. Do not run `git push` or `gh pr create`.
  Fix the findings, then run the skill again.
- If the hook blocks a push, read its output, fix the failing gate, and retry. Do not bypass
  the hook with `--no-verify`, a different command, or a second shell.
- The hook only runs for Claude's Bash tool. A push made directly in the user's terminal is
  not covered.
