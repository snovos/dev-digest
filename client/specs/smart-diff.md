# Smart Diff

**Route:** `/repos/:repoId/pulls/:number?tab=diff` (Files changed tab)
**Status:** accepted

## Goal
A reviewer reads a PR's changed files in a reviewer-friendly order (core logic first,
boilerplate last), sees at a glance which sections, files and lines the agent runs flagged,
and opens and acts on a finding right on the line it cites.

## Behavior

### Toolbar
- The tab header keeps "Files changed · N files" on the left. On the right it shows, in
  order: the existing "Show/Hide comments" button (only when GitHub comments exist), a
  **Show findings / Hide findings** button, and a segmented control **Smart order | Original order**.
- The segmented control has two pressed-state buttons; exactly one is pressed.
- Defaults on every visit: **Smart order** and **findings shown**. The choice lives in the
  tab's component state: it is kept while the tab is open and resets on reload or on
  leaving the tab (same as the comments toggle and the review-run severity filter).
- The Show/Hide findings button is shown only when at least one finding is marked on the diff.

### Original order
- Files render in the order GitHub returns them (current behaviour), with no group headers.
  Line findings and inline finding cards work as in Smart order.

### Smart order
- Above the files: the label "REVIEWER-ORDERED DIFF" and a summary "N files · +A −D"
  (sum of the files' additions and deletions).
- Files are grouped by role, in this order. Empty groups are not shown.
  1. **Core logic**: "The substance of the change — review closely"
  2. **Tests**: "Checks that the change works"
  3. **Wiring**: "Hooks the core into the app"
  4. **Docs**: "Explains the change"
  5. **Boilerplate**: "Generated / mechanical — skim"
  Tests and Wiring are two separate groups (user decision, 2026-12-06).
- Each group header shows, left to right: a **chevron button** that collapses or expands the
  whole section, a coloured square (one colour per role), the role name, its subtitle and, on
  the right, the section's **finding count** (when it has findings and findings are shown), the
  section's file count ("61 files"), and an **expand/collapse all files** icon button (⇕).
- Section finding count: a dot plus the number of non-dismissed findings on the section's
  files (including findings that match no rendered line). The dot uses the colour of the most
  severe finding in the section (red blocker, amber warning, blue suggestion).
- Collapsing a section hides all of its file cards; the header stays. Expanding it shows the
  cards again, opened by the initial expansion rule, or by the section's last expand/collapse-all
  choice if one was made. All sections start expanded.
- The expand/collapse-all button opens every file card in the section when its last choice was
  "collapse" or no choice was made yet ("Expand all files"), and closes every card otherwise
  ("Collapse all files"). It affects only its own section. The user can still open or close
  any single file afterwards.
- Section collapse and expand-all choices live in the tab's component state and reset like
  the other toggles.
- Within a group, files keep their original relative order.
- A file's role is decided from its path only (no LLM), first match wins:
  1. Boilerplate: lock files (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `*.lock`),
     snapshots (`*.snap`, `__snapshots__/`), generated code (`*.generated.*`, `*.pb.*`,
     `*.min.*`, `dist/`, `build/`, `**/migrations/**`).
  2. Docs: `*.md`, `*.mdx`, `*.rst`, `*.txt` files, anything under `docs/`, `LICENSE*`, `CHANGELOG*`.
  3. Tests: `*.test.*`, `*.spec.*`, `__tests__/`, `test/`, `tests/`, `e2e/`.
  4. Wiring: barrel files (`index.ts|tsx|js|jsx|mjs|cjs`), entry points
     (`server.*`, `app.*`, `main.*` with a JS/TS extension), `config.*`, `*.config.*`, `.env.example`,
     `package.json`, `tsconfig*.json`, `Dockerfile`, `docker-compose*.yml`, CI files under `.github/`.
  5. Core logic: everything else.

### Findings on the diff
- Findings come from every review on the PR (`GET /pulls/:id/reviews`, the same data as the
  Findings tab), excluding findings that were dismissed.
- **File chip:** a file with at least one finding shows, right after its path, one chip: the
  icon of its most severe finding in that severity's colour, plus the file's total finding
  count (for example `⚠ 2`). One chip per file, not one per severity (matches the mock).
- Each rendered diff line whose new-side line number lies in a finding's
  `start_line`–`end_line` range gets a coloured left bar **and a full-row tint** in the
  severity colour: red for critical, amber for warning, blue for suggestion. The UI calls
  critical findings "blocker". When several findings cover one line, the most severe sets
  the bar and tint.
- **Line icons:** the first rendered line of each finding's range shows, at its right edge,
  one icon button per finding anchored there (most severe first). They replace the v1 text
  label (`blocker` / `warning` / `suggestion`), which is no longer shown. Each button's
  accessible name is "<severity>: <finding title>" and it reports `aria-expanded`.
- **Inline finding card:** clicking a line icon opens the finding card directly under that
  line, inside the diff. It is the same card as the Agent runs tab: severity icon, title,
  category chip, `file:start-end`, confidence, rationale, "Suggested fix", and the card's
  actions (**Accept**, **Dismiss**), plus a collapse caret. Clicking the icon again or the
  card header closes it. Several cards can be open at once, on the same or different lines.
- Card actions behave exactly as in the Agent runs tab (`POST /findings/:id/accept|dismiss`).
  After the action, the PR's reviews are refetched: a dismissed finding loses its bar, tint,
  icon, card, and its share of the file and section counts; an accepted finding keeps its
  markers and its card shows "accepted".
- Deleted (old-side) lines never carry a marker: findings cite new-side line numbers
  (the grounding gate checks new-side lines only).
- A finding whose range matches no rendered line (for example a full-file finding, or a
  file without patch text) still counts in the file chip and the section count, but has no
  line icon and no inline card. It stays reachable from the Agent runs tab.
- **Hide findings** hides every file chip, section count, bar, tint and line icon, and closes
  every open finding card. **Show findings** brings the markers back with no card open.
- Initial expansion is by role (user decision, 2026-12-06): files whose role is **Core logic**
  or **Tests** start expanded; **Wiring**, **Docs** and **Boilerplate** files start collapsed.
  Exception: a file with at least one non-dismissed finding always starts expanded, whatever
  its role. The same rule applies in Original order (by each file's role). The old
  "200 or fewer changed lines" size rule no longer applies on this tab. Hiding findings does
  not re-collapse anything, and the user can still open or close any file.
- Inline GitHub comments keep working as today in both orders.

## Acceptance criteria
- [ ] AC1: Given a PR with files of several roles, when the Files changed tab opens, then "Smart order" is pressed and the files appear under group headers in the order Core logic, Tests, Wiring, Docs, Boilerplate, with empty groups omitted.
- [ ] AC2: Given Smart order, when the tab renders, then each group header shows its name, subtitle and file count, and the "REVIEWER-ORDERED DIFF" header shows "N files · +A −D" totals.
- [ ] AC3: Given Smart order, when "Original order" is clicked, then the group headers disappear and the files render in API order; clicking "Smart order" restores the groups.
- [ ] AC4: Given the paths `pnpm-lock.yaml`, `src/__snapshots__/a.test.ts.snap`, `README.md`, `src/a.test.ts`, `src/api/public/index.ts`, `src/server.ts`, `src/config.ts`, `vite.config.ts` and `src/billing.ts`, when classified, then they are boilerplate, boilerplate, docs, tests, wiring, wiring, wiring, wiring and core.
- [ ] AC5 (changed): Given a non-dismissed warning finding on `src/a.ts` lines 3–4, when the diff renders, then the `src/a.ts` header shows a warning chip with count 1, new-side lines 3 and 4 have an amber bar and amber row tint, line 3 shows one finding icon button named "warning: <title>", and line 4 shows none.
- [ ] AC6 (changed): Given a critical and a suggestion finding on the same line, when the diff renders, then that line has the red bar and tint, shows two icon buttons with the blocker first, and the file chip shows the blocker icon with count 2.
- [ ] AC7 (changed): Given a dismissed finding, when the diff renders, then it adds no chip, section count, bar, tint or icon.
- [ ] AC8 (changed): Given findings are shown and a finding card is open, when "Hide findings" is clicked, then no chip, section count, bar, tint, icon or finding card is rendered; when "Show findings" is clicked, the markers return and no card is open.
- [ ] AC9: Given a PR with `src/billing.ts` (core), `src/a.test.ts` (tests), `src/server.ts` (wiring, no findings), `src/config.ts` (wiring, one finding), `README.md` (docs) and `pnpm-lock.yaml` (boilerplate), when the tab opens in either order, then `src/billing.ts`, `src/a.test.ts` and `src/config.ts` are expanded and `src/server.ts`, `README.md` and `pnpm-lock.yaml` are collapsed.
- [ ] AC10: Given a PR with no findings, when the tab opens, then no Show/Hide findings button is shown and files expand by role only (Core logic and Tests expanded, the rest collapsed).
- [ ] AC11 (changed): Given a finding whose range covers only a deleted line or no rendered line, when the diff renders, then the file chip and the section count include it and no line marker or line icon is rendered for it.
- [ ] AC12: Given Smart order, when a section's chevron button (`aria-expanded="true"`) is clicked, then that section's file cards are not rendered, its header stays, the button reports `aria-expanded="false"`, and other sections are unchanged; clicking it again renders the cards again.
- [ ] AC13: Given a Wiring section whose files start collapsed, when its "Expand all files" button is clicked, then every file in that section is expanded and the button becomes "Collapse all files"; clicking it collapses every file in that section; files in other sections keep their state.
- [ ] AC14: Given a Core logic section with one critical and two warning findings across its files and one dismissed finding, when the tab renders, then its header shows a red finding dot with count 3 before the file count, and a section with no findings shows no finding count.
- [ ] AC15: Given a finding with a rendered line, when its line icon is clicked, then the finding card (title, category, `file:start-end`, confidence, rationale, Suggested fix, Accept, Dismiss) renders directly under that line and the icon reports `aria-expanded="true"`; clicking the icon again or the card header closes it; two different findings' cards can be open at the same time. This holds in both orders.
- [ ] AC16: Given an open inline finding card, when Dismiss is clicked, then the same finding action as the Agent runs tab is sent (`dismiss` for that finding id and PR) and the PR's reviews are refetched; once the refetched data has the finding dismissed, its bar, tint, icon and card are gone and the file and section counts drop by one.
- [ ] AC17: Given an open inline finding card, when Accept is clicked, then the `accept` action is sent for that finding id and PR, and after the refetch the line keeps its markers.

## Out of scope
- Per-file LLM "✨ summary" badge and the "What this does: …" line.
- The `SmartDiff` / `SmartDiffResponse` contract in `vendor/shared/contracts/brief.ts` and a server endpoint for it; split suggestions.
- Keeping the order, findings, section or expand-all choice after reload.
- **Learn, Thread and "Turn into eval case"** actions on the finding card: the Agent runs card
  offers only Accept and Dismiss today, and the server exposes only `accept` and `dismiss`
  finding routes. Adding them is a separate feature for both tabs.
- Opening findings that match no rendered line from the file chip.
- Overview, Intent and Blast-radius cards; milestones M1–M8.
