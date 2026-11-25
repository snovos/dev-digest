---
name: frontend-architecture
description: Folder structure and module architecture for the DevDigest client (Next.js 15 App Router). Use when deciding where a new component, hook, constant, type, util/helper, or business rule should live; when moving code between folders; when promoting a colocated component to shared; or when reviewing import direction in client/src.
metadata:
  version: "1.0.0"
---

# Frontend architecture: structure and placement

This skill decides **where code lives and what may import what** in `client/src`.
It does not repeat component-design, state, hook, RSC or testing rules; those live in the
skills listed below. Sources and rationale are in `references.md`.

## 0. Scope: which skill owns what

| Question | Owner |
|---|---|
| Where a file or folder goes; import direction; constants/types/helpers placement; business-logic layering | **this skill** |
| Component design, composition, derive-don't-store, state location, `useEffect`, hooks, memoization | `react-best-practices` |
| `'use client'`, serializable props, file conventions, data patterns, Suspense, route handlers | `next-best-practices` |
| Test structure and queries | `react-testing-library` |
| Zod schemas and inferred types | `zod` |

If a rule from another skill names a folder that differs from this repo (for example
`react-best-practices` says shared utilities go in `utils/`), **this repo's layout wins**:
`client/AGENTS.md` is the source of truth.

## 1. The folder map (authoritative for `client/src`)

| Kind of code | Location | Notes |
|---|---|---|
| Route page / layout | `src/app/**/page.tsx`, `layout.tsx` | Thin: read params, call hooks, compose feature components. |
| Route-local feature UI | `src/app/**/_components/<Name>/` | Private folder (not routable). Lives beside the one route that uses it. |
| Route-local helpers, types, constants | Same `_components/<Name>/` folder, or `src/app/**/_lib/` for route-wide ones | Never leaves the route until promoted (§4). |
| App shell (nav, breadcrumbs, shortcuts) | `src/components/app-shell/` | Cross-route chrome only. |
| Shared components | `src/components/<Name>/` | Used by two or more routes or features. Has domain knowledge, unlike vendor UI. |
| Vendored UI primitives | `src/vendor/ui/` (`@devdigest/ui`) | Copy of the shared package. Generic, no domain logic. Do not edit locally; keep in sync. |
| Vendored contracts | `src/vendor/shared/` | Copy of server Zod contracts. Keep in sync with `server/src/vendor/shared`. |
| Server data access | `src/lib/api.ts` | Transport only. One function per endpoint. No React imports. |
| Data hooks | `src/lib/hooks/use-<thing>.ts` | The only place TanStack Query keys and calls live. |
| Domain logic (pure) | `src/lib/<domain>.ts` | Named by domain (e.g. `findings.ts`, `pr-status.ts`). No React, no I/O. |
| Generic pure helpers | `src/lib/<descriptive-name>.ts` | e.g. `format-duration.ts`. One concern per file. |
| UI strings | `messages/en/*.json` | Not in TSX. |
| Tests | Beside the source (`*.test.tsx`, `*.test.ts`) | Same folder as what they test. |

Do not create `utils/`, `helpers/`, `common/` or `shared/` folders inside `src`. These are the
catch-all names this structure exists to avoid. `src/lib/` is the one place for non-UI code.

## 2. Import direction

Allowed imports go one way. Read the arrow as "may import from":

```
app/** (pages, layouts)
  └─► app/**/_components/<Name>/  (route-local features)
        ├─► components/**         (shared UI, app shell)
        ├─► vendor/ui, vendor/shared
        └─► lib/hooks/*  ─► lib/api.ts
                         └─► lib/<domain>.ts  (pure)
```

Rules:

1. **Pure modules import nothing from the UI layers.** `src/lib/<domain>.ts` and `src/lib/api.ts` never import React, components, hooks or `app/`. This keeps business rules testable without rendering. It mirrors `reviewer-core/`, which keeps I/O out of pure logic.
2. **Hooks do not import components.** `lib/hooks/*` may import `lib/api.ts` and `lib/<domain>.ts`, nothing else in the UI.
3. **Features do not import other features.** If two route-local features need the same thing, promote it (§4) to `components/` or `lib/`, then both import from there. Two features importing each other is a structure smell.
4. **Shared code never imports route-local code.** `components/` and `lib/` cannot reach into `app/**/_components/`.
5. **Import the file, not a barrel.** Do not add `index.ts` re-export files inside feature folders. Barrels hinder tree-shaking and slow dev compiles (see `references.md`, Vercel source). Import `@/components/app-shell/Breadcrumbs` directly.
6. **`app/` is a leaf.** Nothing imports from a `page.tsx` or `layout.tsx`.

## 3. Where non-component code goes

### Constants

- A constant lives in the module that gives it meaning. A severity-to-colour map belongs with the severity component or the findings domain module, not in a global file.
- Promote to a shared module (`src/lib/constants.ts` or a domain file) only when two or more unrelated modules need the same value. Create the file at that point, not in advance.
- Read configuration (API base URL, flags) in one module. Do not scatter `process.env` reads.
- User-visible text is a message key, never a constant string.

### Types and schemas

- Colocate a type with the code that produces it.
- Contract types come from Zod schemas in `src/vendor/shared`, inferred with `z.infer`. Do not hand-write a second copy.
- Component prop types live in the component's file, not in a shared `types.ts`.

### Utils vs helpers vs domain logic

There are two kinds of pure function. Use the table to choose:

| Function describes… | Put it in | Example |
|---|---|---|
| A business rule or domain concept | `src/lib/<domain>.ts` | `groupFindingsBySeverity(findings)` in `findings.ts` |
| A generic operation with no domain meaning | `src/lib/<descriptive-name>.ts` | `formatDuration(ms)` in `format-duration.ts` |
| Used by one component only | Beside that component | A local `formatRow` inside `_components/PRRow/` |

Rules:

- No file named `utils`, `helpers` or `common`. A reader must guess a file's contents from its name.
- A helper is not "generic" just because it is small. Start it beside its one caller and move it only when a second caller appears.
- Helper functions used by a component are defined outside the component body, so they are pure and not re-created per render. (The rule itself is in `react-best-practices`; this skill fixes where they are stored.)

## 4. Colocation and promotion

Start code as close to its use as possible. Move it outward only when the second consumer exists.

```
route-local  ──(second route needs it)──►  src/components/<Name>/  or  src/lib/<name>.ts
shared UI    ──(generic, no domain)─────►  src/vendor/ui  (via the vendored package, not directly)
```

- **Promote on the second consumer**, not on a guess that something might be reused.
- When promoting, move the component, its test and its helpers together. Do not leave a re-export shim at the old path.
- Demote if a shared item ends up with one consumer again. Shared folders should not hold dead-weight code.
- Do not promote UI into `src/vendor/ui` from feature code. That folder is a vendored copy; changes go to the upstream package.

## 5. Business logic layering

The layering that keeps rules testable:

1. **Domain rule** (`lib/<domain>.ts`): a pure function. Input → output. Example: deciding whether a finding is grounded in the diff.
2. **Transport** (`lib/api.ts`): calls the server and returns typed data. It does not interpret the data.
3. **Hook** (`lib/hooks/use-<thing>.ts`): connects transport and domain rules to React through the query cache, invalidation and derived values.
4. **Component**: renders what the hook returns and forwards user events to the hook.

Placement checks:

- If a function calls no hook and touches no React, it belongs in `lib/<domain>.ts`, not in a component or hook file.
- If logic needs server data and a cache, it belongs in a hook, not in a pure module.
- If a component body contains a rule ("if the PR is stale and has no findings, hide the badge"), move the rule into `lib/<domain>.ts` and call it from the component.
- Page files (`src/app/**/page.tsx`) contain no business rules at all.

## 6. Splitting a component into files and folders

Structure, not thresholds. The size and prop-count thresholds are in `react-best-practices`.

- A component with its own folder is `_components/<Name>/<Name>.tsx` plus `<Name>.test.tsx`. Internal sub-components that have no use outside the folder sit in the same folder as separate files.
- Split into a sub-component when it has its own name in the design, its own data, or its own state. A visual piece that only exists to shorten a parent does not need a file.
- Keep a sub-component inside its parent's folder until it has a second consumer. Then promote it per §4.
- Do not split a hook out of a component just to shorten the file if it has no reuse and no separate concern.

## 7. Route structure in Next.js

- Route-local code lives in `_`-prefixed folders so it is never routable. Only `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx` and `route.ts` make a segment public.
- Use a route group `(name)` only to share a layout across sibling routes. Do not add groups for organization alone.
- Do not add Next.js route handlers that proxy the Fastify API in `server/`. The client calls the API through `lib/api.ts`.
- File-convention details (special files, parallel and intercepting routes) are in `next-best-practices/file-conventions.md`.

## 8. Review checklist (structure only)

1. Is the file in the folder §1 names for its kind of code?
2. Do all imports follow §2? Does any `lib/` or `components/` file import from `app/` or from a feature?
3. Does any feature import from another feature? If yes, promote the shared part.
4. Is there a `utils`, `helpers`, `common` or barrel `index.ts` file? Replace it with named files.
5. Is business logic in a pure `lib/<domain>.ts` module, not inside JSX or a hook?
6. Is a constant or type defined in a module that owns it, and promoted only with a second consumer?
7. Is code promoted with its test, and is no re-export shim left behind?
8. Could a reader guess each new file's contents from its name?

## Related

- `client/AGENTS.md` and `client/docs/react-front-practices.md` — repo rules and the long-form rationale.
- `references.md` — sources for this skill.
