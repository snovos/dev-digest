# Client architecture and structure

How code is organized in `client/src` and why. The rules Claude follows are in
`client/AGENTS.md`. The working version of this guidance is the `frontend-architecture`
skill (`.claude/skills/frontend-architecture/SKILL.md`, v1.0.0); its sources are in
`.claude/skills/frontend-architecture/references.md`.

Component design, state, hooks and Next.js rendering rules are not repeated here. They are
in the `react-best-practices` and `next-best-practices` skills.

## 1. Folder map

| Kind of code | Location |
|---|---|
| Route page / layout | `src/app/**/page.tsx`, `layout.tsx`. Thin: read params, call hooks, compose. |
| Route-local feature UI | `src/app/**/_components/<Name>/`. Private folder, beside the route that uses it. |
| Route-local helpers | Same folder, or `src/app/**/_lib/` for route-wide ones. |
| App shell | `src/components/app-shell/` (nav, breadcrumbs, shortcuts). |
| Shared components | `src/components/<Name>/`, once a second route or feature needs them. |
| Vendored UI | `src/vendor/ui/` (copy of `@devdigest/ui`). Do not edit locally. |
| Vendored contracts | `src/vendor/shared/` (copy of server Zod contracts). Keep in sync. |
| Server data access | `src/lib/api.ts`. Transport only. |
| Data hooks | `src/lib/hooks/use-<thing>.ts`. Wrap `api.ts` with TanStack Query. |
| Domain rules (pure) | `src/lib/<domain>.ts`, named by domain. |
| Generic helpers | `src/lib/<descriptive-name>.ts`, one concern per file. |
| UI strings | `messages/en/*.json`. |
| Tests | Beside the source. |

No `utils/`, `helpers/`, `common/` or `shared/` folders in `src`. No barrel `index.ts` inside
feature folders; import files directly.

## 2. Import direction

```
app/** ─► app/**/_components/<Name>/ ─► components/**, vendor/ui, vendor/shared
                                     └─► lib/hooks/* ─► lib/api.ts
                                                     └─► lib/<domain>.ts (pure)
```

- `lib/<domain>.ts` and `lib/api.ts` import no React, components or `app/`.
- Hooks do not import components.
- Features do not import other features. Promote the shared part instead.
- Shared code never imports route-local code.
- Nothing imports from `page.tsx` or `layout.tsx`.

Why: pure modules can be tested without rendering, and the same rule as `reviewer-core/`
(no I/O in pure logic). Sources for the shape: Next.js project structure (private folders,
"unopinionated" about shared code) and Bulletproof React (search-only).

## 3. Constants, types, helpers

- **Constants** live beside the module that gives them meaning. Promote to a shared file only
  when two or more unrelated modules need them.
- **Types** are colocated with their producer. Contract types come from `z.infer` on the
  Zod schemas in `src/vendor/shared`, not hand-written copies.
- **Helpers:** a domain rule goes in `lib/<domain>.ts`. A generic operation goes in
  `lib/<descriptive-name>.ts`. A helper used by one component stays beside that component.
  No catch-all file names.
- **Config** (API base URL, flags) is read in one module, not scattered `process.env` lookups.

## 4. Business logic layering

1. Domain rule: pure function in `lib/<domain>.ts`.
2. Transport: `lib/api.ts` returns typed data.
3. Hook: `lib/hooks/` connects both to React through the query cache.
4. Component: renders the hook's output and forwards events.

If a component body contains a rule, move it to step 1.

## 5. Colocation and promotion

Start code next to its use. Promote when the second consumer exists, not before. Move the
component, its test and its helpers together, and leave no re-export shim. Demote if a shared
item drops back to one consumer.

Sources: Kent C. Dodds' colocation writing (search-only) gives the "colocate until it hurts,
then abstract" principle.

## 6. Verification

Sources and their status (verified or search-only) are listed in
`.claude/skills/frontend-architecture/references.md`. The Next.js project-structure page was
read in full. Feature-Sliced Design, Bulletproof React and Kent C. Dodds' full articles were
not read.

## Related

- `.claude/skills/frontend-architecture/SKILL.md`: working guidance and review checklist.
- `client/AGENTS.md`: rules Claude must follow when editing `client/`.
- `client/docs/README.md`: index of client docs.
