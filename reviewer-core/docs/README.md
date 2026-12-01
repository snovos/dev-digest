# reviewer-core — module documentation

**Package:** `@devdigest/reviewer-core` · pure review engine: diff → prompt → LLM → grounded findings

For the rules Claude must follow when editing, see [`../AGENTS.md`](../AGENTS.md).
For the pipeline in detail, see [`../README.md`](../README.md). For dated gotchas, see
[`../insights.md`](../insights.md).

## Overview

- **Pure:** no database, filesystem or network calls. The only side effect is the injected
  `LLMProvider`. I/O belongs in `server/`.
- **Source only:** the package never emits JavaScript. `server/` imports this TypeScript
  directly through the `@devdigest/reviewer-core` path alias.
- **Pipeline:** `assemblePrompt` builds the prompt and fences untrusted content with
  `wrapUntrusted`; the grounding gate (`src/grounding.ts`) drops findings that do not cite a
  line in the diff; the score is recomputed from surviving findings.
- **Contracts:** `Review`, `Finding` and `Verdict` come from `@devdigest/shared`. They are not
  redefined here.

## Commands

- Tests (hermetic, stubbed LLM, no keys or network): `npm test`
- Typecheck (doubles as the build): `npm run typecheck`

## Index

_Add a line per document as it is written, for example:_
- `pipeline.md` — step-by-step review pipeline with inputs and outputs
