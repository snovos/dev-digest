# Test Quality skills (import pack)

Seven skills for the **Test Quality Reviewer** agent. They are meant to be imported
through the studio, not seeded, so the import path is exercised too.

Files:

- `test-branch-coverage.md` — new branches and error paths must have tests.
- `test-edge-cases.md` — boundary values, empty input, duplicates, ordering.
- `test-mocking-and-flakes.md` — over-mocking and flaky-test patterns.
- `test-assertion-strength.md` — assertions that prove the changed result, not just that code ran.
- `test-async-and-timers.md` — awaited promises, rejections checked, fake timers over fixed waits.
- `test-database-integration.md` — real Postgres in `*.it.test.ts`, clean state, constraint and tenant checks.
- `test-react-queries.md` — role and text queries, user actions, hook-level mocks.

## Import

Skills → **Add Skill** → **Import from file**, then choose either:

- one `.md` file (imports that single skill), or
- a zip of the three files (imports all seven in one step). Make it with
  `zip -j test-quality.zip docs/skills/test-quality/test-*.md`.

Each file's first `#` heading becomes the skill name. Uncheck any you do not want, then
press **Import**.

## Link to the agent

Agents → **Test Quality Reviewer** → **Skills** tab. Check the skills you want. Drag them to
set the order. Each change saves immediately.
