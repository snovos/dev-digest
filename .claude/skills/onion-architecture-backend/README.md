# onion-architecture-backend

A project skill for the DevDigest server (`server/`, Fastify 5 + Drizzle + Postgres). It
tells Claude where backend code belongs and which imports are allowed, using the onion
(ports-and-adapters) architecture.

**Version:** 1.0.0 (see `metadata.version` in `SKILL.md`). Bump the minor version when you add
a section, and the major version when you change a rule that existing code relies on.

## What is in this folder

| File | Purpose |
|---|---|
| `SKILL.md` | The skill itself: rings, dependency rule, ports, services, adapters, delivery, composition root, testing, review checklist, known deviations. Loaded by Claude on demand. |
| `references.md` | Sources for each rule, with verification status (verified, search-only, synthesis) and known gaps. |
| `README.md` | This file: what was created, how it fits with the rest of the repo, and how to maintain it. |

Nothing outside this folder was changed. No existing skill, no skills catalog and no server
file was edited.

## When Claude uses it

The skill triggers on work involving server structure: adding or moving a module, deciding
whether code is a rule, service, port, repository, adapter or route, wiring a dependency in
`platform/container.ts`, reviewing imports in `server/src`, or deciding how errors cross layers.

It does not cover Fastify, Drizzle, Zod or Postgres mechanics. Those are in their own skills.

## How it relates to other skills

| Skill | Relationship |
|---|---|
| `fastify-best-practices` | Plugin, hook and decorator mechanics. **Overridden** on DI and repository access: routes never reach repositories, and the container wires dependencies. See `SKILL.md` §0. |
| `drizzle-orm-patterns` | Query and schema mechanics. Its repository example is used for queries only. |
| `postgresql-table-design` | Table design. Not used by this skill. |
| `zod` | Schema mechanics. This skill only says where schemas are used (delivery and contracts). |
| `frontend-architecture` | The client-side counterpart of this skill. |
| `reviewer-core/` | Not a skill, but the domain core for review logic. The skill says never to reimplement it in `server/`. |

## How it maps to the server

| Ring | Where |
|---|---|
| Domain core | `reviewer-core/`, pure files in `src/modules/<name>/` |
| Application | `src/modules/<name>/service.ts` |
| Ports | `src/vendor/shared` (external), next to each service (repository) |
| Adapters | `src/modules/<name>/repository.ts`, `src/adapters/**`, `src/db/**` |
| Delivery | `src/modules/<name>/routes.ts`, `src/app.ts`, `src/server.ts` |
| Composition root | `src/platform/container.ts`, `src/modules/index.ts` |

The server already follows most of this. `SKILL.md` §11 lists the four places that do not.

## Known deviations

These are findings from reading the code on 2026-11-24, not changes made in this task:

1. `src/modules/reviews/service.ts` imports `AgentRow` from `db/rows.js`.
2. `src/modules/repo-intel/service.ts` imports `extractEndpoints` from an adapter file.
3. `AppError` in `src/platform/errors.ts` carries HTTP status codes.
4. ~~`src/modules/reviews/` has both `repository.ts` and a `repository/` folder.~~ Fixed 2026-12-07: the repository is now `repository/index.ts`.

Fixing these is optional and should happen when the file is next changed. This skill does not
require a separate refactor.

## How the sources were checked

Primary texts (Palermo parts 1–3, Seemann, Martin, Graça, Jansen, Stemmler) were read in full
through web fetch on 2026-11-24. Part 4 of Palermo's series and the Cockburn and Martin book
texts were not read. Node/TypeScript-specific guidance is weaker than the primary sources: it
comes from two articles, and no official standard exists. See `references.md`.

## Maintenance

- Update the skill when the server layout changes (for example, when a `domain/` folder is added
  or the container moves).
- When a deviation in §11 is fixed, remove its row and bump the minor version.
- Keep sources in `references.md`. Add a source there before citing it in `SKILL.md`.
- If a rule conflicts with an existing skill, record the override in `SKILL.md` §0. Do not edit the other skill.
