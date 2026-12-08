# Agents

Project subagents for Claude Code. Each one is a Markdown file with YAML frontmatter,
checked into version control so the whole team gets the same agents. Claude delegates to an
agent automatically when a task matches its `description`, or you can ask for one by name
("use the planner to …").

Related: skills are in [`../skills/`](../skills/README.md), hooks in [`../hooks/`](../hooks/),
and the project rules every agent inherits are in the root [`AGENTS.md`](../../AGENTS.md)
(`CLAUDE.md` is a symlink to it).

## Catalog

| Agent | Role | Writes | Model | Preloaded skills | Guard hook |
|-------|------|--------|-------|------------------|------------|
| [researcher](researcher.md) | Finds facts in the repo or on the web and returns a cited report | Nothing | sonnet | `response-schema`, `deprecation-policy`, `semver-discipline` | None (read-only by its prompt's Bash whitelist) |
| [planner](planner.md) | Turns a task into a file-level plan plus a feature spec | `client\|server\|reviewer-core/specs/*.md` only | opus | `frontend-architecture`, `onion-architecture-backend`, `engineering-insights` | [`planner-write-guard.sh`](../hooks/planner-write-guard.sh) |
| [implementer](implementer.md) | Executes an approved plan, runs the gates, reports evidence | Source, tests, strings, spec status (`accepted` → `shipped`), insights | inherit | `frontend-architecture`, `onion-architecture-backend`, `engineering-insights` | [`protected-paths-guard.sh`](../hooks/protected-paths-guard.sh) |
| [test-writer](test-writer.md) | Writes or extends tests for a plan's Tests table, a spec's acceptance criteria, or existing code | Test files, e2e flow JSON, package `insights.md` | inherit | `engineering-insights` | [`scoped-write-guard.sh tests`](../hooks/scoped-write-guard.sh), [`readonly-bash-guard.sh --gates`](../hooks/readonly-bash-guard.sh) |
| [plan-verifier](plan-verifier.md) | Checks a plan against the working tree, runs the gates, reports per-item status with evidence | Nothing | sonnet | None | [`readonly-bash-guard.sh --gates`](../hooks/readonly-bash-guard.sh) |
| [architecture-review](architecture-review.md) | Read-only review of a diff against the architecture and contract skills and the invariants | Nothing | opus | `frontend-architecture`, `onion-architecture-backend` | [`readonly-bash-guard.sh`](../hooks/readonly-bash-guard.sh) |
| [doc-writer](doc-writer.md) | Turns an implemented plan and its code into module docs, keeps READMEs accurate | `<pkg>/docs/**/*.md`, package `README.md`, root `README.md` | sonnet | None | [`scoped-write-guard.sh docs`](../hooks/scoped-write-guard.sh), [`readonly-bash-guard.sh`](../hooks/readonly-bash-guard.sh) |
| [brainstorm](brainstorm.md) | Explores a problem before planning and returns 2–4 approaches with trade-offs and a recommendation | Nothing | opus | `frontend-architecture`, `onion-architecture-backend` | [`readonly-bash-guard.sh`](../hooks/readonly-bash-guard.sh) |
| [security-reviewer](security-reviewer.md) | Read-only security review of a diff against the `security` skill and the security invariants | Nothing | opus | `security` | [`readonly-bash-guard.sh`](../hooks/readonly-bash-guard.sh) |

None of the agents can start other agents: `Agent` is left out of `tools` on purpose. When
test-writer or architecture-review need outside research, they return a `## Research needed`
block and stop (or continue, if it isn't blocking). The main session runs `researcher` and
re-invokes the agent with the report under `## Research input`.

### researcher

Read-only investigation of code, docs, git history and the public web. It asks clarifying
questions first when the prompt is empty, ambiguous, or contains `interview`. Every finding
cites `path:line`, a commit or a URL, with a confidence level, and searches that found
nothing are listed explicitly. It labels API-contract findings using the three
contract skills.

### planner

Produces the **plan** (how to build it, returned in its reply and not saved) and, when
behaviour changes, the **spec** (what it does and how we know it works, saved in the repo).

- **Context, in order:** root and package `AGENTS.md`, package `insights.md` (required, read
  in full), specs, `TESTING.md`, and the closest existing feature to copy.
- **Insights are binding.** Each entry that applies must change a step, a check, a test, a
  reuse or a risk, and appears in the plan's "Insights applied" table. Stale entries go under
  "Insights to correct".
- **Skill routing** comes from the table in `pr-self-review` (Step 2), so it isn't kept in two
  places.
- **Specs:** one per feature, covering client and server together. Created as `draft`. Only
  the user sets `accepted`.
- **Hook:** may write only `client|server|reviewer-core/specs/*.md` (no `..`, no subfolders).

### implementer

Executes the plan it is handed, as written.

- **Refuses to start** if the plan isn't `ready` or the spec isn't `accepted`.
- **Stays in scope:** only the plan's files. It copies the sibling file the plan names, loads
  each named skill with the Skill tool before writing that step's code, and lists anything
  else it notices as follow-ups.
- **Verification loop per step:** change → check → read the failure → fix → rerun. It stops
  after 3 failed attempts. Final gates match `pr-self-review` Step 3.
- **Closes the loop:** marks the spec `shipped`, appends `Correction:` and new insights per
  `engineering-insights`, and returns a fixed report (steps, gates, acceptance criteria,
  deviations, what needs the user).
- **Hook:** blocks edits to `server/src/db/migrations/**`, `docker compose down -v`, and
  `git commit/push/reset --hard/clean` and `gh pr create`.

### test-writer

Writes tests that prove behaviour at the seams, per `TESTING.md` (one happy path plus the
edge that matters, no coverage chasing). Runs after the implementer to fill gaps in the
plan's Tests table or a spec's acceptance criteria; the implementer still writes the tests
the plan lists.

- **Refuses to start** if the target code doesn't exist yet, or the request is spec-driven
  and the spec is `draft`.
- **Suite choice** follows the `TESTING.md` suite map. It extends an existing test file
  before creating one and copies the nearest sibling's helpers (`server/src/adapters/mocks.ts`,
  `server/test/helpers/pg.ts`). It loads `react-testing-library`, `drizzle-orm-patterns` or
  `zod` with the Skill tool per area.
- **Never fixes production code.** A test that fails because the code is wrong stays, marked
  **FAILS — suspected bug**. Missing mocks or seams go under "Needs the implementer".
- **Hooks:** may write only test files, e2e flow JSON and package `insights.md`; a file that
  imports `test/helpers/pg` must be named `*.it.test.ts`. Bash is limited to read-only git
  commands and the package gates; `*.it.test.ts` runs only after `docker info` succeeds.

### plan-verifier

Checks the plan it is handed against the actual working tree. Plans aren't saved, so the
plan text must be in the prompt.

- **Per item:** every step, Definition-of-done item, Tests-table row, contract or
  vendored-copy entry and spec acceptance criterion gets a status: `implemented`, `partial`,
  `missing`, `deviated` or `unverifiable`, with `path:line`, test names or command output.
- **Re-runs the evidence.** It runs each step's Check and the plan's Verification gates
  itself and never infers a pass from another agent's report.
- **Scope check:** lists changed files the plan doesn't name. A schema change with no
  migration is reported as "Needs the user: `pnpm db:generate`".
- **Hook:** read-only; Bash is limited to read-only git commands, the package gates and
  `docker info`.

### architecture-review

Read-only review of structure and contracts (not style, security or gates). The default
scope is the branch diff against `main` plus uncommitted changes.

- **Skill routing** comes from the `pr-self-review` Step 2 table. Contract paths (vendored
  `shared`, response schemas) also route to `response-schema`, `deprecation-policy` and
  `semver-discipline`.
- **Checklists:** `frontend-architecture` §8, `onion-architecture-backend` §10, and the
  `pr-self-review` Step 4 invariants, including vendored-copy sync.
- **Evidence only:** every finding cites `path:line` and the skill section or `AGENTS.md`
  rule it breaks. Known deviations in `onion-architecture-backend` §11 are reported as
  pre-existing unless the diff touches them.
- **Output:** severity-ranked findings (severity as in `pr-self-review` Step 6), a contract
  impact table, and a verdict: `PASS`, `PASS WITH NOTES` or `CHANGES REQUIRED`.
- **Hook:** Bash is limited to read-only git commands; no `Write` or `Edit` tools.

### doc-writer

Turns an implemented plan and the code that implemented it into module documentation:
business rules, flows, decisions and why.

- **Where docs go:** `<pkg>/docs/<topic>.md` in the package that owns the logic, plus its
  line in `<pkg>/docs/README.md` "Index". Package and root `README.md` only when commands,
  setup, the route map or the feature list changed. The README is the source of truth, so a
  doc never contradicts it.
- **Describes the code, not the plan.** Where they differ, it reports the difference. Every
  rule cites `path:symbol`; endpoints point to their schema in `vendor/shared` instead of
  restating shapes.
- **Never edits** specs, `AGENTS.md`, `insights.md`, `docs/agent-prompts/**`, `docs/skills/**`
  or `e2e/specs`. Spec drift and proposed rule changes go in its report.
- **Hooks:** may write only `<pkg>/docs/**/*.md`, package `README.md` and root `README.md`.
  Bash is limited to read-only git commands.

### brainstorm

Read-only ideation before planning, when the approach is not decided yet.

- **Grounded options:** finds what already exists (specs, contracts, modules, hooks) and cites
  `path:line`; options that break an `AGENTS.md` invariant are listed as rejected.
- **Output:** 2–4 distinct approaches with packages touched, contract impact, effort and risk,
  a recommendation, questions for the user, and a handoff paragraph for the planner.
- **Hook:** no `Write` or `Edit` tools; Bash is limited to read-only git commands. Web
  research is allowed, without sending private details.

### security-reviewer

Read-only security review of a diff. `/pr-self-review` does not cover security, so this runs
alongside `architecture-review`.

- **Checks:** the `security` skill (OWASP Top 10:2025) plus DevDigest invariants: secrets only
  via `SecretsProvider`, untrusted PR content wrapped (`wrapUntrusted`, `INJECTION_GUARD`),
  grounding and score recomputation, no SSRF from PR content, path and argv safety in git
  adapters, Zod validation and tenant scoping, rate limits on LLM routes, and no PR text or
  raw provider errors in logs.
- **Evidence only:** every finding has `path:line`, the rule, an exploit scenario and a fix
  direction; credentials are located, never repeated.
- **Output:** severity-ranked findings and a verdict (`PASS`, `PASS WITH NOTES`,
  `CHANGES REQUIRED`).
- **Hook:** no `Write` or `Edit` tools; Bash is limited to read-only git commands.

## Workflow

```mermaid
flowchart LR
  T[Task] -.->|approach unclear| B[brainstorm]
  B -.->|recommended option| P
  T --> P[planner]
  P -->|plan in reply| U{You review}
  P -->|spec: draft| S[(specs/*.md)]
  U -->|set spec: accepted| S
  U -->|pass plan| I[implementer]
  S -->|acceptance criteria| I
  I -->|spec: shipped| S
  I -->|Correction / new entries| N[(insights.md)]
  N -->|next task| P
  I -->|code + tests, gates green| TW[test-writer]
  TW -->|missing tests added| V[plan-verifier]
  V -->|VERIFIED| A[architecture-review]
  V -->|GAPS FOUND| I
  A -->|CHANGES REQUIRED| I
  V -->|VERIFIED| SR[security-reviewer]
  SR -->|CHANGES REQUIRED| I
  A -->|PASS| D[doc-writer]
  SR -->|PASS| D
  D -->|docs + READMEs| PR["/pr-self-review, then push"]
```

Plans aren't saved: the main session passes the plan text to every agent.

0. Optional: "Use brainstorm on X" when the approach is not decided; pass its handoff
   paragraph to the planner.
1. "Use the planner to plan X." Review the plan in the chat and the spec diff, then set the
   spec to `Status: accepted`.
2. "Run the implementer with this plan."
3. "Run the test-writer with this plan and the implementer report" to cover acceptance
   criteria that have no test yet.
4. "Run the plan-verifier with this plan" (and the implementer and test-writer reports).
5. "Run architecture-review and security-reviewer on this branch" (they can run in parallel).
6. If the verifier reports `GAPS FOUND` or the review reports `CHANGES REQUIRED`, pass the
   findings back to the implementer, then repeat from step 3.
7. "Run the doc-writer with this plan."
8. Review the diff, then run `/pr-self-review` before pushing.

## Design decisions and why

| Decision | Reason | Source |
|----------|--------|--------|
| Short, single-purpose `description` fields, with "use proactively" where delegation should be automatic | Claude chooses agents by their description. Descriptions share a token budget, so detail belongs in the body | [S1] |
| `tools` allowlists: read-only planner, write-capable implementer | "Limit tool access". Docs examples give reviewers read tools and add `Edit` only where code must change | [S1] |
| Hard rules enforced by hooks, not only by prompt text | A Bash-enabled agent "can still change files through Bash". Prompt rules aren't deterministic, and rules with no exceptions belong in hooks | [S1], [S2] |
| `Agent` left out of `tools` | Subagents can nest up to three levels by default. Omitting `Agent` turns this off for that agent | [S1] |
| Key skills listed in `skills:`, others loaded with the Skill tool | Skills are not inherited by subagents. `skills:` injects full content (it costs context), so keep the list short | [S1], [S4] |
| Rely on the inherited root `AGENTS.md` and restate only critical invariants | Subagents load the `CLAUDE.md` hierarchy (here a symlink to `AGENTS.md`) | [S1] |
| Separate durable spec from ephemeral plan | Spec-first, then build from a written definition of done in a clean context | [S2] |
| Every step has a pass/fail check, and the report shows the command and its output | "Give Claude something it can run that comes back pass or fail". Ask for evidence, not claims | [S2] |
| Planner → implementer instead of one do-everything agent | Start simple and add structure only when needed. Orchestrator-workers pattern. Each step grounded in the environment | [S3] |
| Implementer refuses `draft` specs and reports deviations instead of improvising | Scope is something only the user knows. Agents read requests conservatively, so they stop and ask | [S2] (inferred) |
| Insights read before planning and written after implementing | Repo process from the `engineering-insights` skill and root `AGENTS.md` (session start and wrap-up) | `../skills/engineering-insights/SKILL.md` |
| Skill routing reused from `pr-self-review` | One source of truth, so the planner, implementer and review check the same skills | `../skills/pr-self-review/SKILL.md` |
| Fixed output templates and an interview mode (researcher, planner questions) | Structured, citable output. Ask only when the answer changes the work | Repo convention (`researcher.md`) |
| Write scopes of test-writer and doc-writer enforced by `scoped-write-guard.sh` (`tests` / `docs` argument) | The scope is a rule with no exceptions, so it belongs in a hook. The `tests` scope also enforces the `*.it.test.ts` naming invariant | [S1], [S2], root `AGENTS.md` |
| Bash for the new agents limited by `readonly-bash-guard.sh` (`--gates` adds the package test/typecheck commands) | Closes the "a Bash-enabled agent can still change files" gap for read-only and test-only agents: single commands, no redirects, no chaining | [S1] |
| Research through the main session (`## Research needed` handback), not nested agents | Keeps `Agent` out of `tools`; the main session runs `researcher` and re-invokes the agent with `## Research input` | [S1], researcher Template C |
| architecture-review severity copied from `pr-self-review` Step 6 | Both reports rank the same defect the same way | `../skills/pr-self-review/SKILL.md` |

## Sources

Researched 2026-12-04 with the `researcher` agent.

- **[S1]** Claude Code docs: Subagents (frontmatter fields, `skills:`, tool scoping, nesting,
  CLAUDE.md inheritance, best practices): https://code.claude.com/docs/en/sub-agents
- **[S2]** Claude Code docs: Best practices (spec first, pass/fail checks, evidence, hooks vs
  CLAUDE.md, reviewing against a spec): https://code.claude.com/docs/en/best-practices
- **[S3]** Anthropic engineering: Building effective agents:
  https://www.anthropic.com/engineering/building-effective-agents
- **[S4]** Claude docs: Agent Skills best practices (descriptions, progressive disclosure,
  SKILL.md under 500 lines, plan-validate-execute):
  https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices
- **[S5]** Anthropic engineering: Equipping agents for the real world with Agent Skills:
  https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills

Not used as authority: community planner/implementer examples seen only as search results
(not opened), and therefore not relied on. Anthropic publishes no official planner/implementer
template; the pairing here combines [S1]–[S3] with this repo's conventions.

## Adding or changing an agent

- **Frontmatter:** `name` and `description` are required. Set `tools` explicitly (an omitted
  `tools` field inherits everything) and leave out `Agent` unless nesting is intended.
- **Description:** say what it does and when to use it, in one or two sentences. Put the
  detail in the body.
- **Enforcement:** any rule with no exceptions gets a hook in `../hooks/`, wired through the
  agent's `hooks:` frontmatter. Test it with sample JSON on stdin (exit `2` blocks).
- **Reuse:** point to skills and `AGENTS.md` instead of copying their rules.
- **Catalog:** add the agent to this README.
- Agent changes load in a new session, or via `/agents`.
