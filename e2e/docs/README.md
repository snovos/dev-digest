# e2e — module documentation

**Package:** `@devdigest/e2e` · deterministic browser flows driven by Vercel agent-browser (no LLM, no API key)

For the rules Claude must follow when editing, see [`../AGENTS.md`](../AGENTS.md).
For setup and running, see [`../README.md`](../README.md). For dated gotchas, see
[`../insights.md`](../insights.md). Flow files live in [`../specs/`](../specs/) and are
JSON command lists, not feature specs.

## Overview

- **Flows:** each flow is `specs/NN-name.flow.json`, an ordered list of agent-browser commands.
  `{BASE}` is replaced with `E2E_BASE_URL`.
- **Assertions:** `wait --text` / `wait --url`, or `assert.stdoutIncludes`. Locators are
  deterministic (`--url`, `--text`, `find role|text|label`). The AI `chat` command is never used.
- **Data:** flows assume a freshly seeded database, read-only seeded data and no model calls.
- **Runner:** `pnpm e2e:hermetic` boots an isolated stack on alternate ports and tears it down.
  Prefer it over `pnpm test`, which runs against the running stack.

## Commands

- Hermetic run (recommended): `pnpm e2e:hermetic`
- Against a running stack: `pnpm test`
- Typecheck: `pnpm typecheck`

## Index

_Add a line per document as it is written, for example:_
- `flows.md` — list of flows, what each one covers, and the data it needs
