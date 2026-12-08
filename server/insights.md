# server — insights

Read via the `engineering-insights` skill. Rules live in `server/CLAUDE.md`; setup in `server/README.md`.

## What works

- **Unit tests run without Docker**: `pnpm exec vitest run --exclude '**/*.it.test.ts'`. DB tests are the only ones that need Docker. [2026-11-20]
- **Hermetic tests cover the skills pure logic** — `parseSkillMarkdown`, `readZip`, `formatSkillBlock` and `toSkillDto` have unit tests in `test/skills-pure.test.ts` → run the hermetic command [2026-11-25]
  Verified: `pnpm exec vitest run --exclude '**/*.it.test.ts'` → 24 files, 194 tests passed
  Confidence: high


## What does not work

- **Starting the API on a fresh DB without migrating**: `relation "…" does not exist` on first request. Run `pnpm db:migrate` first. [2026-11-20]
- **Skills DB lifecycle test skips without Docker** — `test/skills-lifecycle.it.test.ts` is skipped when `docker info` fails, so publish/restore/cascade/link-guard behavior is unverified on this machine → run it where Docker is available [2026-11-25]
  Verified: `docker info` failed on the dev machine this session
  Confidence: high


## Codebase patterns

- **Migrations are never applied on boot.** The server does not run migrations when it starts. Schema change: edit `src/db/schema/*.ts` → `pnpm db:generate` → `pnpm db:migrate`. Why: keeps boot side-effect free. [2026-11-20]
- **Secrets are read only through `LocalSecretsProvider`** (`src/adapters/secrets/local.ts`). Keys live in `~/.devdigest/secrets.json` (mode 0600), with `process.env` as fallback. `GITHUB_TOKEN` is canonical; `GITHUB_PAT` is the fallback. Never store a key in `AppConfig` or the DB. Why: keeps credentials out of git and DB backups. [2026-11-20]
- **New module wiring**: each feature is `src/modules/<name>/` with `routes.ts`, `service.ts`, `repository.ts`. Register it once in `src/modules/index.ts`. Plugins register before modules so they inherit helmet, cors, rate-limit, SSE and the error handler. [2026-11-20]
- **Tests get adapters from `src/adapters/mocks.ts`**, injected via `src/platform/container.ts`. Do not import real adapters in hermetic tests. [2026-11-20]
- **Rate limit is 120/min globally and is off when `NODE_ENV=test`.** `POST /pulls/:id/review` has a tighter cap. SSE and `/health*` are exempt. Watch for: a test that passes locally but would be throttled in production. [2026-11-20]
- **Skill draft lives on `skills`, published rows in `skill_versions`** — `skills.body` is the autosaved draft; reviews read only the `skill_versions` row whose `version === skills.version` (`SkillsRepository.activeForAgent`) → never read `skills.body` for a review [2026-11-25]
  Why: autosaved drafts must not change what a running review sees
  Verified: code review; DB test not run (see What does not work)
  Confidence: medium
- **Agent skill links are tenancy-checked** — `AgentsService.linkSkill` and `setSkills` now call `AgentsRepository.skillIdsInWorkspace` before writing; before this, any skill UUID could be linked → keep the check when adding link paths [2026-11-25]
  Verified: code review; DB test not run
  Confidence: medium
- **`ConventionsService` takes optional `deps` for hermetic tests** — `new ConventionsService(container, { repo, resolveModel })` swaps the DB repository and the feature-model lookup (which reads `settings` from the DB), so the scan can be tested with `MockLLMProvider` and a temp clone (`test/conventions-pure.test.ts`) [2026-11-30]
  Why: the "one model call" and "no call when unindexed" rules need a test that runs without Docker
  Verified: `pnpm exec vitest run test/conventions-pure.test.ts` → 9 passed
  Confidence: high
- **`parseUnifiedDiff` drops a file section that has no `---`/`+++` header lines** — a fixture with only `diff --git …` + `@@` lines lost its second file, so `IntentService` never saw the changed `specs/*.plan.md` → write diff fixtures with `--- a/…` and `+++ b/…` (`test/intent-service.test.ts`) [2026-12-05]
  Verified: failing then passing run of `pnpm exec vitest run test/intent-service.test.ts`
  Confidence: high
- **`IntentService` is one container instance** — `container.intentService` owns the `PQueue({concurrency: 2})` and in-flight `Set`, so PR list sync, poll, review runs and the intent routes share one de-duplicated queue → do not `new IntentService(container)` in routes (tests construct it with `deps`) [2026-12-05]
  Verified: `test/intent-service.test.ts` concurrency/dedupe case
  Confidence: high
- **Correction: `IntentService` is one container instance** — the in-flight tracker is now a `Map<prId, Promise>` that `ensureForRun` and `detect` await (no second classifier call while a background detection runs), and the constructor takes only narrow `IntentDeps` ports (no `Container`); routes and `ReviewRunExecutor` get the instance once at setup [2026-12-05]
  Verified: `test/intent-service.test.ts` "awaits an in-flight background detection" fails with the await removed, passes with it
  Confidence: high
- **Clone reads are working-tree reads** — `SimpleGitClient.readFile` reads the checkout (base branch), and `fetchPullHead` only creates the `pr-<n>` ref without checkout; the review path never calls `fetchPullHead` (`loadDiff` falls back to `pr_files`) → read PR-head content with `GitClient.readFileAt(repo, headSha, path)` after a best-effort `fetchPullHead` [2026-12-05]
  Verified: `test/git-adapter-safety.test.ts` readFileAt cases (working tree still returns base content)
  Confidence: high

## Tool and library notes

- **Fastify route validation**: Zod schemas for `params`/`body`/response via `fastify-type-provider-zod`. One schema does both validation and serialization. Invalid input returns 422 before the handler runs. [2026-11-20]
- **Drizzle `.returning()` destructure is possibly undefined** — `const [row] = await tx.insert(...).returning()` fails `TS18048` under this tsconfig → guard with `if (!row) throw` (`SkillsRepository.insertPublished`) [2026-11-25]
  Verified: `pnpm typecheck` before and after the guard
  Confidence: high
- **`pnpm typecheck` does not check `test/`** — `server/tsconfig.json` has `"include": ["src/**/*.ts"]` and vitest strips types, so a type error in a test passes both gates → typecheck edited tests with a temporary tsconfig that extends `./tsconfig.json`, sets `"rootDir": ".."` (reviewer-core sources are pulled in) and includes the test files; delete it afterwards [2026-12-05]
  Verified: caught a `never[]` mock return type in `test/intent-service.test.ts` that both gates missed
  Confidence: high


## Recurring errors and fixes

- **`relation "…" does not exist` on first run** → cause: migrations skipped → fix: `pnpm db:migrate`. [2026-11-20]
- **Run stuck in `running` after a crash** → expected: runs left in `running` are marked failed when the engine starts → fix: restart the server; no manual DB edit needed. [2026-11-20]
- **Duplicate skill name → pg `23505` → 409** — insert/update of a clashing name throws a wrapped unique violation → `isUniqueViolation` (`skills/helpers.ts`) checks `err.code` and `err.cause.code`, then `ConflictError` maps it to 409 [2026-11-25]
  Verified: unit test of `isUniqueViolation`; the wrapped shape from the real driver not yet run
  Confidence: medium
- **`Failed query: … ANY(($2)::uuid[])` from a raw `sql` template** — Drizzle expands a JS array interpolated into `sql\`\`` into separate params, so `= ANY(${ids}::uuid[])` becomes a scalar cast to an array and Postgres rejects it → build the list with `idIn(column, ids)` (`skills/repository.ts`), which uses `sql.join` to render `IN ($1::uuid, …)`; or use Drizzle's `inArray` when no table alias is involved [2026-11-30]
  Verified: `test/skills-pure.test.ts` renders the SQL through `PgDialect.sqlToQuery`
  Confidence: high
- **`column "head_sha" of relation "pr_intent" does not exist` in every `.it` suite** — `seed.ts` now inserts the PR intent columns added to `prIntent` (`db/schema/reviews.ts`), and the testcontainers DB is built from `src/db/migrations`, so all 8 `.it` files fail in seeding until the migration exists → run `pnpm db:generate`, review the SQL, then rerun `pnpm exec vitest run .it.test` [2026-12-05]
  Verified: `pnpm exec vitest run .it.test` → 8 files failed, all on this error
  Confidence: high

- **Review diff included already-merged files (245 vs the PR's 70)** — `loadDiff` ran `git diff <base>...<head>` in the clone (`server/clones/<owner>/<name>`, `DEVDIGEST_CLONE_DIR`), whose `main`/`origin/main` were never refreshed (stuck at the starter commit), so findings cited files the PR page never lists → `loadDiff` now uses the local diff only when `localDiffMatchesPr` (same file set as `pr_files`), else the stored GitHub patches (`diff-loader.ts`) [2026-12-06]
  Verified: `git diff --name-only main...702f5d7` → 245 vs 70 `pr_files` rows; `test/diff-loader-pure.test.ts` passes
  Confidence: high
- **Correction: `column "head_sha" of relation "pr_intent" does not exist` in every `.it` suite** — migration `0013_tiresome_nocturne.sql` now creates the column; seeding succeeds and the `.it` suites run [2026-12-07]
  Verified: `pnpm exec vitest run .it.test` → 9 files, 41/42 passed (the one failure is listed under Open questions)
  Confidence: high
- **Correction: `reviews.it.test.ts` "finding actions" failed once in the full `.it` run** (Open questions, 2026-12-07) — cause found: `appWith` mocked only `openai`/`anthropic`, so every run's intent detection called the real OpenRouter model (`review_intent` default) with the local key, and the "Closes #471" fixture called real GitHub; the test sat at ~9.9 s against `waitForPrRuns`'s 10 s timeout, which returns silently, so under full-suite load the reviews came back empty → `appWith` now injects `github: new MockGitHubClient()` and `openrouter: new MockLLMProvider(...)`; any `.it` app that triggers a run must mock **all** providers plus GitHub [2026-12-07]
  Why: a missing provider mock is not an error; it falls through to the real adapter and spends real tokens.
  Verified: `pnpm exec vitest run .it.test` twice, 43/43; `reviews.it` 22 s → 2.6 s
  Confidence: high

## Session notes

- - **Skills feature build, server side** — schema, module, review wiring and the agent unlink route were added; the migration for `skills_workspace_name_uq` and `skill_versions.note` was not generated (see Open questions) [2026-11-25]
  Verified: `pnpm typecheck` clean; hermetic suite 194 passed
  Confidence: high

## Open questions

- - **Skills migration not generated** — `pnpm db:generate` was blocked by an auto-mode permission check, so the unique index and `note` column have no migration yet → settled by the user running `pnpm db:generate`, reviewing the SQL, then `pnpm db:migrate` and the `.it` tests [2026-11-25]
  Confidence: medium
- **Agent link guard and skill lifecycle unverified against Postgres** — the `.it` tests are unrun → settled by running `pnpm exec vitest run .it.test` with Docker [2026-11-25]
  Confidence: medium
- **`reviews.it.test.ts` "finding actions" failed once in the full `.it` run** — `reviews[0].findings[0].id` was undefined (`reviews.it.test.ts:250`) when all 9 `.it` files ran together, but `pnpm exec vitest run reviews.it` passed 6/6 alone; cause not identified (parallel testcontainers load or a review not yet persisted) → settled by rerunning the full `.it` suite a few times and checking whether the failure repeats [2026-12-07]
  Confidence: low
- **`waitForPrRuns` times out silently** (`server/test/reviews.it.test.ts`) — other `.it` suites that trigger a review may also reach real OpenRouter/GitHub through intent detection; only `reviews.it` mocks them → settled by making the helper throw on timeout and running the full `.it` suite [2026-12-07]
  Confidence: medium

## Decisions

- **Zip import uses node `zlib`, no zip library** — no zip package is installed and adding one needs a network install → `readZip` (`skills/zip.ts`) reads stored and deflate entries, rejects encrypted, ZIP64, and `..`/absolute paths, and caps expansion at 10 MB [2026-11-25]
  Why: keeps the dependency list unchanged for a small, bounded reader
  Verified: `test/skills-pure.test.ts` readZip cases
  Confidence: high
- **Skill block header carries the version** — `formatSkillBlock` writes `### name (vN)` before each body, so the run trace shows which text was used without changing `RunTrace` [2026-11-25]
  Why: reproducibility per run without a contract change
  Verified: unit test `prompt blocks`
  Confidence: high
- **Skill usage is found by matching the trace header string** — the Stats tab counts runs whose `prompt_assembly.skills` contains `### <name> (v`; the format is written by `formatSkillBlock` (`skills/helpers.ts`) → changing that header breaks Stats silently, so change `SkillsRepository.usageCounts` in the same commit [2026-11-30]
  Why: no join table links runs to skills; the trace is the only record of which skill text a run used
  Verified: code review only; `skills-lifecycle.it.test.ts` stats case not run (no Docker)
  Confidence: medium
- **Smart-diff reads files through `getPrFileStats(workspaceId, prId)`, not `getPrFiles`** — the `SmartDiffRepository` port (`modules/reviews/smart-diff-service.ts`) returns domain `SmartDiffFileInput[]` and is workspace-scoped (`repository/pull.repo.ts` checks `getPull` first; two queries instead of a join keep the stored file order). `getPrFiles(prId)` stays unscoped for `diff-loader.ts`, whose callers already scoped the PR. The reviews repository now lives only in `modules/reviews/repository/index.ts` [2026-12-07]
  Verified: `smart-diff.it.test.ts` (404 across workspaces, AC27)
  Confidence: high

## Legacy entries

## 2026-11-20 — Migrations are not applied on boot
The server never migrates on start. First-run errors like `relation ... does not exist`
mean `pnpm db:migrate` was skipped.
Why: keeps boot side-effect free and makes migrations an explicit step.

## 2026-11-20 — Secrets are never in AppConfig or the DB
Keys live in `~/.devdigest/secrets.json` (0600), with `process.env` as fallback. Entered
via Settings or `.env`. `LocalSecretsProvider` is the only read point.
Why: keeps credentials out of git and out of database backups.

## 2026-11-20 — Orphaned runs are reaped on boot
Runs left in `running` (e.g. after a crash) are marked failed when the engine starts.
Watch for: a run stuck "running" after restart is expected to be reaped, not a hang.

## 2026-11-20 — Rate limit is off in tests
Global 120/min limit is disabled under `NODE_ENV=test`. SSE and `/health*` are exempt.
Watch for: a test that passes locally but would hit the limit in production.
