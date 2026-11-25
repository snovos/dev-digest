# frontend-architecture — references

Sources and rationale for `SKILL.md`. Scope is structure and architecture only; sources for
component design, state, hooks and Next.js rendering are in the skills that own them.

Verification key:
- **verified** — page read in full, or the quoted part read, on 2026-11-24.
- **search-only** — seen only as a search snippet. Treat as lower confidence.
- **synthesis** — our recommendation built from the sources; no single source states it.

## Official: Next.js

| Source | Used for | Status |
|---|---|---|
| [Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) | `_folder` private folders; `(group)` routes; `src/`; "unopinionated" about shared code; routes are public only with `page`/`route` | verified |
| [Routing colocation](https://nextjs.org/docs/app/building-your-application/routing/colocation) | Same content as the page above (redirects there) | verified |

## Official: React

| Source | Used for | Status |
|---|---|---|
| [Thinking in React](https://react.dev/learn/thinking-in-react) | Components map to data-model pieces; build static first | verified |
| [Sharing State Between Components](https://react.dev/learn/sharing-state-between-components) | Shared state lives in the closest common parent (supports placement of shared vs local code) | verified |
| [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | Hooks share logic, not state (supports hooks as the connection layer) | verified (partial) |

## Official: Next.js (other, cited by the skill)

| Source | Used for | Status |
|---|---|---|
| [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | Pages are server components by default; boundary placement | verified |

## Secondary and community

| Source | Used for | Status |
|---|---|---|
| [Kent C. Dodds — Colocation](https://kentcdodds.com/blog/colocation) | Keep related code, tests and comments together; "colocate until it hurts, then abstract" | search-only |
| [Kent C. Dodds — Application State Management with React](https://kentcdodds.com/blog/application-state-management-with-react) | Server state vs UI state separation (supports `lib/hooks` as the server-state layer) | search-only |
| [Feature-Sliced Design docs](https://feature-sliced.github.io/documentation) | Layer-based dependency direction; considered, not adopted wholesale | search-only |
| [Bulletproof React](https://github.com/alan2207/bulletproof-react) | Feature-based structure; shared code promoted out of features | search-only (linked `docs/project-structure.md` not read) |
| [Vercel — How we optimized package imports in Next.js](https://vercel.com/blog/how-we-optimized-package-imports-in-next-js) | Barrel-file cost; basis for the "no barrel index.ts" rule | search-only |
| [Next.js `optimizePackageImports`](https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports) | Barrel-file performance | search-only |

## Where the rules come from

| Rule in SKILL.md | Basis |
|---|---|
| Folder map (§1) | Next.js private folders and route groups (verified); repo rules in `client/AGENTS.md` |
| Import direction (§2) | Synthesis. Mirrors `reviewer-core/` (no I/O in pure logic) and the `lib/hooks → lib/api` rule in `client/AGENTS.md` |
| No barrel `index.ts` (§2.5) | Vercel and Next.js optimizePackageImports (search-only) |
| No `utils`/`helpers`/`common` (§1, §3) | Synthesis. Repo convention; the feature-based guidance in Bulletproof React (search-only) points the same way |
| Promote on second consumer (§4) | Synthesis; consistent with Kent C. Dodds' colocation (search-only) |
| Business-logic layering (§5) | Synthesis; supported by Thinking in React and custom-hook guidance (verified) |

## Known gaps

- The Next.js "Updating Data" page returned 404 and was not used.
- The `server-only` package and Bulletproof React's full structure doc were not read.
- Kent C. Dodds' and Feature-Sliced Design's full text were not read.
