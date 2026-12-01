# onion-architecture-backend — references

Sources for `SKILL.md`. Read on 2026-11-24 unless marked otherwise.

Verification key:
- **verified** — page read in full (or the quoted part read) via web fetch.
- **search-only** — seen only as a search snippet.
- **synthesis** — our recommendation built from the sources; no single source states it.

## Primary sources: Onion Architecture

| Source | Used for | Status |
|---|---|---|
| Jeffrey Palermo, [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) (2008-07-29) | Origin of the pattern. Core is the domain model; repository interfaces in the first ring; UI, infrastructure and tests at the outer edge. "All coupling is toward the center." | verified |
| Jeffrey Palermo, [part 2](http://jeffreypalermo.com/blog/the-onion-architecture-part-2/) (2008-07-30) | Worked example: controller depends only on interfaces defined in the core; an IoC container injects implementations | verified |
| Jeffrey Palermo, [part 3](http://jeffreypalermo.com/blog/the-onion-architecture-part-3/) (2008-08-04) | Four tenets: "Inner layers define interfaces. Outer layers implement interfaces." "All application core code can be compiled and run separate from infrastructure." Infrastructure defined as code that is "a commodity" | verified |
| Jeffrey Palermo, [part 4](http://jeffreypalermo.com/blog/onion-architecture-part-4-after-four-years/) | Linked from parts 1–3 | not read |

## Related primary sources

| Source | Used for | Status |
|---|---|---|
| Mark Seemann, [Layers, Onions, Ports, Adapters: it's all the same](https://blog.ploeh.dk/2013/12/03/layers-onions-ports-adapters-its-all-the-same/) (2013-12-03) | Applying Dependency Inversion to layered architecture gives ports and adapters. UI and data access must not depend on each other; both point inward to the domain | verified |
| Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) (2012-08-13) | Dependency Rule: "source code dependencies can only point inwards." Circles: entities, use cases, interface adapters, frameworks and drivers. Data crossing boundaries should be simple structures, not entities or database rows | verified |
| Herberto Graça, [Explicit Architecture #01](https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/) (2017-11-16) | "the Ports (Interfaces) belong inside the business logic, while the adapters belong outside." Use cases in the application layer; repositories as domain-facing abstractions over the persistence engine | verified |
| Khalil Stemmler, [Clean Node.js Architecture](https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/) (updated 2019-06-06) | Node/TypeScript version of the same idea; "Domain Layer code can't depend on Infrastructure Layer code"; wiring in an entry file, with no separate composition root | verified |
| Remo H. Jansen, [Implementing the onion architecture in Node.js with TypeScript and InversifyJS](https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad) (2018-04-10) | Node/TypeScript onion layers; "dependency inversion and dependency injection are NOT the same thing." Repository interface in the domain, implementation in infrastructure. No use-case classes in the example | verified |

## Background sources

| Source | Used for | Status |
|---|---|---|
| Alistair Cockburn, Hexagonal Architecture (Ports and Adapters) | Origin of the port/adapter vocabulary; linked from Palermo and Seemann | not read |
| Martin, *Clean Architecture* (2017), ch. "The Clean Architecture" | Book version of the Dependency Rule | not read |

## Repo and existing-skill sources

| Source | Used for |
|---|---|
| `server/AGENTS.md`, `server/README.md` | Module pattern (`routes`/`service`/`repository`), DI container, adapters behind interfaces, the rule that `reviewer-core` owns review logic |
| `server/src/platform/container.ts` | Composition root: concrete adapters and repositories are constructed here |
| `server/src/platform/errors.ts` | `AppError` taxonomy, including `statusCode` |
| `fastify-best-practices/rules/database.md`, `decorators.md` | Repository-on-Fastify and decorator DI. Overridden in `SKILL.md` §0 |
| `drizzle-orm-patterns/references/examples.md` (Example 8) | Repository class example. Used for query mechanics only |

## Known gaps

- Palermo part 4, Graça posts #02 and #03, Cockburn's original article, and Martin's book were not read.
- No official TypeScript or Node.js onion-architecture standard exists. The Node-specific guidance here comes from two articles (Jansen, Stemmler) and is weaker than the primary sources.
- Exact rules for transactions across repositories (§4 of `SKILL.md`) are our synthesis; none of the sources settle them.
