---
name: onion-architecture-backend
description: Onion (ports-and-adapters) architecture for the DevDigest server (Fastify 5 + Drizzle + Postgres). Use when adding or moving a module, deciding whether code is a domain rule, a service, a port, a repository, an adapter or a route, wiring dependencies in platform/container.ts, reviewing imports in server/src, or deciding how errors cross layers.
metadata:
  version: "1.0.0"
---

# Onion architecture for the server

Dependencies point **inward**. The domain core knows nothing about HTTP, the database or
external services. Those are outer rings that implement interfaces the core defines.
This skill decides where code lives and what may import what. Mechanics of Fastify, Drizzle,
Zod and Postgres are owned by the skills in §0. Sources are in `references.md`.

## 0. Scope and overrides

| Question | Owner |
|---|---|
| Layers, dependency direction, ports, composition root, module shape, error boundary | **this skill** |
| Fastify plugins, hooks, decorators, route options, error handler mechanics | `fastify-best-practices` |
| Drizzle schema, queries, transactions, migrations mechanics | `drizzle-orm-patterns` |
| Table design, indexes, constraints | `postgresql-table-design` |
| Zod schemas and inference | `zod` |
| Review engine internals (prompt, grounding, scoring) | `reviewer-core/` (repo package) |

**Overrides.** `fastify-best-practices/rules/database.md` shows routes reading
`fastify.repositories.*` directly, and `decorators.md` uses decorators for DI. In this repo
**routes never touch repositories or adapters.** Services receive their dependencies through
`platform/container.ts`. Use Fastify plugins for their mechanics, not as the wiring mechanism.

## 1. The rings

| Ring | Contains | Current location |
|---|---|---|
| **Domain core** | Pure rules, value types, invariants | `reviewer-core/` (review engine); pure files in `src/modules/<name>/` such as `pulls/status.ts`, `reviews/findings.ts` |
| **Application** (use cases) | Services that orchestrate rules and ports | `src/modules/<name>/service.ts` |
| **Ports** (interfaces) | Abstractions the application needs | Shared external ports in `src/vendor/shared` (`LLMProvider`, `GitClient`, `GitHubClient`, `SecretsProvider`, `CodeIndex`, `Embedder`); repository interfaces next to the service that uses them |
| **Adapters** (outer) | Implementations of ports: Drizzle repositories, LLM/GitHub/git clients, secrets | `src/modules/<name>/repository.ts`, `src/adapters/**`, `src/db/**` |
| **Delivery** (outer) | HTTP: route handlers, schemas, server bootstrap | `src/modules/<name>/routes.ts`, `src/app.ts`, `src/server.ts` |
| **Composition root** | The only place that chooses concrete implementations | `src/platform/container.ts`, `src/modules/index.ts` |

## 2. Dependency rule

Read each row as "may import from". Anything not listed is forbidden.

| From | May import | Must not import |
|---|---|---|
| Domain core | Other domain code, `reviewer-core` | `fastify`, `db/**`, `adapters/**`, `platform/**`, `modules/**/routes.ts`, env, network, clock (inject it) |
| Service (application) | Domain core, ports (interfaces), domain types and contract types | `fastify` types (`FastifyRequest`, `reply`), `drizzle-orm`, `db/rows`, concrete `adapters/**`, `platform/container.ts` |
| Repository (adapter) | `db/**`, domain types, ports it implements | `routes.ts`, `service.ts` of other modules |
| External adapter | Its SDK, domain types, the port it implements | Services, routes |
| Routes (delivery) | Its module's service, Zod schemas from `src/vendor/shared`, `modules/_shared/**` | Repositories, `db/**`, adapters, the container |
| Container (composition root) | Everything, for wiring only | Nothing imports the container except bootstrap and tests |

Check with `grep` on every review: services should have no `from 'fastify'`, `from 'drizzle-orm'`,
`from '../../db/'` or `from '../../adapters/'` imports.

## 3. Ports

- Define a port where the **use case** needs it, as an interface. The service's constructor
  takes the interface, and the adapter implements it.
- Shared external ports already exist in `@devdigest/shared`. Reuse them. Do not add a second
  interface for the same capability.
- A repository port exposes the operations the service needs in domain terms
  (`findPullByRef`, `saveReview`), not query builders or Drizzle types.
- A port takes and returns domain or contract types. It never takes a Drizzle row or a
  `FastifyRequest`.

## 4. Services (application layer)

- One service per module, grouping its use cases. Split only when a service exceeds a clear
  responsibility boundary (e.g. review execution vs review queries).
- Constructor-inject ports. No module-level singletons, no `new` of a concrete adapter inside
  a service.
- Input and output are domain or contract types. The service knows nothing about HTTP status
  codes, headers, or serialization.
- A service method is the transaction boundary. Routes never open transactions. The repository
  or a unit-of-work port performs the write; the service decides what to write.
- Clock, random IDs and environment values are injected so services stay deterministic in tests.

## 5. Domain core

- Pure functions and value types. Input → output. No I/O, no logging, no config reads.
- Domain errors describe the broken rule (`PullNotFound`, `FindingNotGrounded`). Mapping to HTTP
  happens at the delivery ring (§7).
- Put each concern in a named file (`status.ts`, `findings.ts`). Do not create `utils.ts`,
  `helpers.ts` or `common.ts`.
- The review rules (prompt, grounding, scoring) live in `reviewer-core/`. Do not reimplement them in
  `server/`; the repo rule in `server/AGENTS.md` says so explicitly.

## 6. Adapters

- Map external shapes to domain types at the adapter edge. Drizzle rows, GitHub payloads and LLM
  responses stop at the adapter.
- A repository converts `db/rows` into domain types before returning. Services never import
  `db/rows.ts`.
- Adapters are the only place that reads secrets, and only through `LocalSecretsProvider`
  (see `server/AGENTS.md`).
- A pure function that a service needs (e.g. parsing endpoints) belongs in the domain core
  or behind a port, never imported from an adapter file.

## 7. Delivery (routes) and errors

- A route does four things: validate with a Zod schema, call one service method, map the result,
  return it. No branching business logic, no repository access.
- Validation failures are `422` before the handler runs (`fastify-type-provider-zod`).
- Errors thrown by services or adapters propagate to the global error handler (`platform/errors.ts`),
  which builds the structured envelope. Routes do not `try/catch` to build responses.
- Target design: services throw domain errors without HTTP codes, and the delivery ring maps them to
  status codes. The current `AppError` carries `statusCode`; see §11 for how to treat that.

## 8. Composition root and module shape

- `platform/container.ts` is the only file that constructs concrete adapters and repositories. It
  already does this; keep it that way. Tests inject mocks through `ContainerOverrides`.
- Register each module once in `src/modules/index.ts`. Plugins (helmet, cors, rate-limit, SSE, error
  handler) register before modules so modules inherit them.
- Module layout for new modules: `routes.ts`, `service.ts`, `repository.ts`, plus pure files named by
  concern. The existing `helpers.ts` and `constants.ts` files are candidates for renaming when touched.
- Schema changes follow `server/AGENTS.md`: edit `src/db/schema/*.ts`, run `pnpm db:generate`, then
  `pnpm db:migrate`. Never edit `src/db/migrations/**`.

## 9. Testing by ring

| Ring | Test | Where |
|---|---|---|
| Domain core | Plain unit tests, no mocks | Beside the file |
| Service | Unit test with ports replaced by `src/adapters/mocks.ts` | Beside the service |
| Repository and routes | Integration test with real Postgres, named `*.it.test.ts` | Imports `test/helpers/pg.ts` |

Test names and commands are in `server/AGENTS.md`. Do not import real adapters in hermetic tests.

## 10. Review checklist

1. Does the file sit in the ring §1 names for its job?
2. Does any service import `fastify`, `drizzle-orm`, `db/**` or a concrete adapter? (§2)
3. Does any route call a repository, adapter, or the container? (§7)
4. Does a repository return Drizzle rows instead of domain types? (§6)
5. Are dependencies injected through the constructor, and is the container the only wiring point? (§8)
6. Is clock, randomness or env read inside a domain or service function instead of injected? (§4)
7. Are transactions opened by a service, not a route? (§4)
8. Is a rule that belongs to `reviewer-core` being reimplemented here? (§5)
9. Are error types free of HTTP codes in the core, or is the mapping at delivery? (§7)
10. Are new files named by concern, with no `utils`, `helpers` or `common` catch-alls? (§5, §8)

## 11. Known deviations in current code

These were found by reading the code on 2026-11-24. Fix them when touching the file, not as a
separate refactor:

| Where | Deviation | Direction |
|---|---|---|
| `src/modules/reviews/service.ts` | Imports `AgentRow` from `db/rows.js` | Move the type to a domain or contract type (§6) |
| `src/modules/repo-intel/service.ts` | Imports `extractEndpoints` from `adapters/codeindex/extract.js` | Move the pure function into the domain core or behind a port (§6) |
| `src/platform/errors.ts` | `AppError` carries `statusCode` | Accepted for now. New domain errors should not add status codes (§7) |
| `src/modules/reviews/` | Both `repository.ts` and a `repository/` folder exist | Pick one layout for the module when next changed (§8) |
| `fastify-best-practices` `database.md` | Recommends routes calling `fastify.repositories.*` | Not followed here (§0) |

## Related

- `server/AGENTS.md`, `server/README.md`: repo rules and the request/DI diagram.
- `reviewer-core/`: the pure review engine that is this server's domain core for reviews.
- `frontend-architecture` skill: the same idea applied to `client/`.
