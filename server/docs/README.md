# server — module documentation

**Package:** `@devdigest/api` · Fastify 5 API over Postgres (pgvector) · port 3001

For the rules Claude must follow when editing, see [`../AGENTS.md`](../AGENTS.md).
For setup, see [`../README.md`](../README.md). For feature requirements, see
[`../specs/README.md`](../specs/README.md) (if present). For dated gotchas, see
[`../insights.md`](../insights.md).

## Overview

- **Routes and modules:** each feature is `src/modules/<name>/` with `routes.ts`,
  `service.ts` and `repository.ts`. A module is registered once in `src/modules/index.ts`.
- **Review engine:** lives in `reviewer-core`. The server wires it to the database, the
  adapters and the run bus; it does not reimplement prompt, grounding or scoring logic.
- **Adapters:** LLM, GitHub, git, secrets, tokenizer and ast-grep are injected through
  `src/platform/container.ts`. Tests use `src/adapters/mocks.ts`.
- **Database:** Drizzle schema in `src/db/schema/*.ts`. Migrations in `src/db/migrations/`
  are generated and reviewed by the user, not edited by hand (see the root `AGENTS.md`).
- **Secrets:** read only through `LocalSecretsProvider` (`src/adapters/secrets/local.ts`).

## Commands

- Dev server: `pnpm dev` (`:3001`)
- Migrate: `pnpm db:migrate`; seed: `pnpm db:seed`; generate after a schema change: `pnpm db:generate`
- Tests: `pnpm exec vitest run --exclude '**/*.it.test.ts'` (hermetic), `pnpm exec vitest run .it.test` (needs Docker)

## Index

_Add a line per document as it is written, for example:_
- `api-routes.md` — route map per module, with request and response schemas
