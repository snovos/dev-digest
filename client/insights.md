# client — insights

Read via the `engineering-insights` skill. Rules live in `client/CLAUDE.md`; setup in `client/README.md`.

## What works

- **Component tests need no API**: `pnpm test` (vitest + jsdom) mocks `fetch`. Browser journeys are covered by `e2e/`, not here. [2026-11-20]
- **Client skills UI tests and typecheck pass** — 27 test files, 108 tests, including the new skills screens, `SkillsTab` and the line-diff helper → run the full suite [2026-11-25]
  Verified: `pnpm exec vitest run` 27 passed; `npx tsc --noEmit -p tsconfig.json` clean
  Confidence: high


## What does not work

- - **Vitest path filter with brackets matches nothing** — `pnpm exec vitest run "src/app/agents/[id]"` → "No test files found", because `[id]` is read as a glob → filter by file name, e.g. `pnpm exec vitest run SkillsTab` [2026-11-25]
  Verified: run in this session
  Confidence: high

## Codebase patterns

- **Components never call `fetch`.** All server data goes through hooks in `src/lib/hooks/*`, which call `src/lib/api.ts`. Change endpoints, caching or error handling in those two places only. [2026-11-20]
- **Pages stay thin.** Feature logic lives in colocated `_components/<Name>/` folders, each with its own `*.test.tsx`. [2026-11-20]
- **Vendored copies, not packages**: `src/vendor/ui` (`@devdigest/ui`) and `src/vendor/shared` (`@devdigest/shared`). A contract change must be copied to the server's `src/vendor/shared` too. Watch for: a type error that appears on only one side of the API boundary. [2026-11-20]
- **App-shell chrome** (nav, breadcrumbs, `g`-then-key shortcuts) lives in `src/components/app-shell`. [2026-11-20]
- **UI strings go in `messages/<locale>/*.json`** (next-intl), never hard-coded in components. [2026-11-20]
- **Client vendored contracts drifted from server** — `client/src/vendor/shared/contracts/knowledge.ts` lacked the `AgentVersion*` schemas; this session synced that one file. `adapters.ts`, `eval-ci.ts`, `productionize.ts` and `trace.ts` still differ → sync the file you change and check with `diff -r server/src/vendor/shared client/src/vendor/shared` [2026-11-25]
  Verified: `diff -r` output in this session
  Confidence: high
- **Skill mutations invalidate through one helper** — `useSkillInvalidation` in `src/lib/hooks/skills.ts` clears `skills`, `skill`, `skill-versions` and `agent-skills`; new skill mutations should reuse it rather than invalidate ad hoc [2026-11-25]
  Confidence: high
- **Severity rank is route-local, not in `severity-tally`** — `src/lib/severity-tally.ts` has no rank; the only one is `SEVERITY_ORDER` in `app/repos/[repoId]/pulls/[number]/_components/FindingsPanel/constants.ts`, which `src/lib` may not import → `src/lib/diff-findings.ts` keeps its own `SEVERITY_RANK` (same order); promote both to one lib module if a third consumer appears [2026-12-06]
  Verified: read both files this session
  Confidence: high
- **Diff-viewer "Add a comment" button renders only on hover** — `CodeLine` shows the `+` (`aria-label="Add a comment on this line"`) only after `onMouseEnter` on the row wrapper, and the composer's submit is labelled "Comment" (`shell.diffViewer.post`), not "Post" → in tests `fireEvent.mouseEnter(row.parentElement)` first, then click `{ name: "Comment" }` inside `act(async …)` (`DiffTab.test.tsx` AC23) [2026-12-07]
  Verified: `pnpm exec vitest run DiffTab` failed on both queries, passed after
  Confidence: high


## Tool and library notes

- - **Kit `FormField` labels are not tied to inputs** — `getByRole("textbox", { name })` fails for `Textarea`; query by placeholder or `document.querySelector("textarea")` [2026-11-25]
  Verified: failing test run in `CreateSkillModal.test.tsx`
  Confidence: high
- **Kit `Checkbox` and `Toggle` roles** — `Checkbox` renders `role="checkbox"` (a button with `aria-checked`); `Toggle` renders `role="switch"` → query these roles in tests [2026-11-25]
  Verified: read `src/vendor/ui/kit/Checkbox.tsx` and `primitives/Toggle.tsx`; `SkillsTab.test.tsx` passes
  Confidence: high
- **Icon names must exist in the kit map** — `"Save"` and `"Trash2"` are not in `src/vendor/ui/icons.tsx` → TS2322 at `SkillEditor.tsx`; use names from the `Icon` object (`Sparkles`, `Trash`) [2026-11-25]
  Verified: `npx tsc --noEmit` error then clean
  Confidence: high
- **`@testing-library/user-event` is not installed in `client/`** — importing it fails with `Failed to resolve import "@testing-library/user-event"` → use `fireEvent` from `@testing-library/react`, as the existing component tests do (`IntentCard.test.tsx`) [2026-12-05]
  Verified: failing run, then `pnpm exec vitest run IntentCard` 4 passed
  Confidence: high
- **Kit `Button` `active` only changes `kind="tertiary"`** — the other kinds ignore `active` in `src/vendor/ui/primitives/Button.tsx`; `aria-pressed` passes through `...rest` → for a segmented control use `kind="tertiary"` with `active` + `aria-pressed` (`DiffTab` order toggle) [2026-12-06]
  Verified: read `Button.tsx`; `DiffTab.test.tsx` asserts `aria-pressed`
  Confidence: high

- **`toHaveStyle` matches CSS custom-property values in jsdom** — `expect(row).toHaveStyle({ background: "var(--warn-bg)" })` passes for an inline `background: SEV[sev].bg` and fails once the tint is removed → safe to assert severity tints by token in `DiffTab.test.tsx` [2026-12-06]
  Verified: removed the background from `markerRowFor`, AC5/AC6 tests failed; restored, 17 passed
  Confidence: high


## Recurring errors and fixes

- - **`Found multiple elements with the text` on a menu label** — an empty-state CTA and a menu item share "Create from scratch" → assert with `getAllByText` in `SkillsLibraryView.test.tsx` [2026-11-25]
  Verified: test run
  Confidence: high
- **`.next/types/validator.ts`: Type '"/conventions"' does not satisfy the constraint 'AppRoutes'** — appears in `tsc --noEmit` right after adding a new `src/app/<route>/page.tsx`, because Next's generated route types are stale → ignore it until `pnpm dev` or `pnpm build` regenerates `.next/types`; source files are fine [2026-11-30]
  Verified: only error in `pnpm exec tsc --noEmit -p tsconfig.json`; all source typechecks
  Confidence: high
- **`tsc` reports missing `@devdigest/shared` exports that do exist** — after copying `contracts/knowledge.ts` into `src/vendor/shared`, the first `tsc` (tsconfig `incremental: true`) reported TS2305 for the new names; a second run was clean → re-run before chasing the error [2026-11-30]
  Verified: same command, second run, no errors
  Confidence: medium

- **`Module not found: Can't resolve './contracts/findings.js'` in `next dev`/`next build`** — a runtime (non-`type`) import from `@devdigest/shared` in client code pulls `src/vendor/shared/index.ts` into the webpack bundle, and Next can't resolve its `./contracts/*.js` re-exports; vitest resolves them, so tests and `tsc` stay green → use `import type` only, and mirror runtime values locally with a drift test (`CHIP_ORDER` in `src/lib/intent.ts`, `FEATURE_MODELS` in `src/lib/feature-models.ts`) [2026-12-05]
  Verified: error reported from the running app with the value import; `pnpm build` → `✓ Compiled successfully` after switching to `import type`
  Confidence: high

## Session notes

- - **Skills feature build, client side** — library, detail/editor, import dialog, create modal and agent Skills tab added; `pnpm build` not run [2026-11-25]
  Verified: vitest and tsc as above
  Confidence: high

## Open questions

- - **Client production build not run** — `pnpm build` was not run this session → settled by running it [2026-11-25]
  Confidence: medium
- **No e2e journey for skills yet** — the spec's e2e journey in `e2e/` is not written → settled when that journey is added [2026-11-25]
  Confidence: medium

## Decisions

- **Agent Skills tab has no optimistic state** — `SkillsTab.tsx` renders links from `useAgentSkillLinks`; a failed change reverts when the refetch runs → keeps the server as the only source, matching "saves on the fly" [2026-11-25]
  Confidence: high
- **Publish flushes the autosave first** — `SkillEditor.onPublish` saves pending edits before publishing, so the published text is what the user saw [2026-11-25]
  Why: without the flush, a publish right after typing would release the previous draft
  Confidence: high
- **`messages/en/skills.json` rewritten to agreed scope** — the old copy described URL import and "untrusted" skills, which the agreed scope dropped → keys now match the components; audit with the key-check script before adding copy [2026-11-25]
  Confidence: high
- **Inline finding cards reach the shared diff viewer only through a render slot** — `FindingCardSlot` (`openIds`, `onToggle`, `render`) in `src/components/diff-viewer/FileCard/FileCard.tsx`; `DiffTab` passes `render = (f) => <FindingCard … />`, so `src/components/diff-viewer/**` never imports `src/app/**`. Expand/collapse-all remounts a section's cards via the `DiffViewer` `resetKey` prop (losing per-file open state there is accepted) [2026-12-06]
  Confidence: high
- **File roles come from the server; `file-role.ts` only groups** — `DiffTab` builds `roleMap` and `sensitivePaths` from `useSmartDiff` and calls `startsExpanded(role, findingCount, sensitive)`; when the request fails, `role` is null and only files with findings start open (AC21). One `showAnnotations` toggle drives comments and findings (default shown). `ROLE_ORDER` stays a hand copy of `SmartDiffRole.options` with a drift test, because a runtime `@devdigest/shared` import breaks `next build` (see "Module not found" entry) [2026-12-07]
  Verified: `pnpm test` 186/186, `pnpm build`
  Confidence: high

## Legacy entries

## 2026-11-20 — Component tests mock fetch, not the API
Vitest + jsdom tests mock `fetch` so they need no API, DB or browser. Real user
journeys are covered by `e2e/`.
Why: fast, hermetic component tests; browser flows stay a small, deterministic set.

## 2026-11-20 — All data access goes through hooks
Components never call `fetch` directly. Hooks in `src/lib/hooks/*` wrap `src/lib/api.ts`.
Why: one place to change endpoints, caching and error handling.

## 2026-11-20 — Vendored UI and contracts are copies
`src/vendor/ui` (`@devdigest/ui`) and `src/vendor/shared` (`@devdigest/shared`) are
copies, not published packages. A contract change must be synced to the server copy.
Watch for: a type error that only appears on one side of the API boundary.
