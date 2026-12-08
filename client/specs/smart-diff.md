# Smart Diff

**Route:** `/repos/:repoId/pulls/:number?tab=diff` (Files changed tab)
**Status:** shipped

## Goal
A reviewer reads a PR's changed files in a reviewer-friendly order (core logic first,
boilerplate last), sees at a glance which sections, files and lines the agent runs flagged,
and opens and acts on a finding right on the line it cites. File roles come from the server
(`GET /pulls/:id/smart-diff`), so the same classifier can later filter files before prompt
assembly in the review engine.

## Behavior

### Toolbar
- The tab header keeps "Files changed · N files" on the left. On the right it shows, in
  order: one **Show comments & findings / Hide comments & findings** button and a segmented
  control **Smart order | Original order**.
- The comments & findings button is shown when the PR has at least one GitHub comment or at
  least one finding marked on the diff. It replaces the separate comments and findings
  toggles (user decision, 2026-12-07).
- The segmented control has two pressed-state buttons; exactly one is pressed.
- Defaults on every visit: **Smart order** and **comments & findings shown**. The choice lives
  in the tab's component state: it is kept while the tab is open and resets on reload or on
  leaving the tab (same as the review-run severity filter).
- **Hide comments & findings** hides inline and outdated GitHub comments, every file chip,
  section count, bar, tint and line icon, and closes every open finding card.
  **Show comments & findings** brings comments and markers back with no finding card open.
- Posting an inline comment while hidden switches the toggle to shown (a just-posted comment
  must not stay hidden). This also brings the finding markers back; no finding card opens.
- Hiding does not re-collapse any file or section.

### Loading and errors
- While the PR's reviews or its smart diff (`GET /pulls/:id/smart-diff`) are loading, the tab
  shows one loading placeholder instead of the files, so the initial expansion already knows
  every file's role and findings.
- If the smart diff request fails, the files render in **Original order**, the "Smart order"
  button is disabled, and a muted note says the smart order is unavailable. Files with at
  least one non-dismissed finding start expanded; all other files start collapsed. Findings,
  comments and the toggle work as usual.

### Original order
- Files render in the order GitHub returns them, with no group headers. Line findings and
  inline finding cards work as in Smart order.

### Smart order
- Above the files: the label "REVIEWER-ORDERED DIFF" and a summary "N files · +A −D"
  (sum of the files' additions and deletions).
- Files are grouped by the role the server returns, in this order. Empty groups are not shown.
  1. **Core logic**: "The substance of the change — review closely"
  2. **Tests**: "Checks that the change works"
  3. **Wiring**: "Hooks the core into the app"
  4. **Docs**: "Explains the change"
  5. **Boilerplate**: "Generated / mechanical — skim"
  Tests and Wiring are two separate groups (user decision, 2026-12-06).
- A file shown on the tab that is missing from the smart diff response (for example a file
  added by a re-import between the two requests) is placed in Core logic.
- Each group header shows, left to right: a **chevron button** that collapses or expands the
  whole section, a coloured square (one colour per role), the role name, its subtitle and, on
  the right, the section's **files-with-findings count** (when it has findings and findings
  are shown), the section's file count ("61 files"), and an **expand/collapse all files**
  icon button (⇕).
- Section count: a dot plus "N files with findings", where N is the number of the section's
  files that have at least one non-dismissed finding (including findings that match no
  rendered line). It is a file count, not a finding count (user decision, 2026-12-07). The dot
  uses the colour of the most severe finding in the section (red blocker, amber warning,
  blue suggestion).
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

### Classification (reviewer-core)
- A file's role is decided from its path only (no LLM), case-insensitive, by whole directory
  segment, first match wins, in this rule order (user decision, 2026-12-07):
  1. **Boilerplate**: lock files (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `*.lock`),
     snapshots (`*.snap`, `__snapshots__/`), generated code (`*.generated.*`, `*.pb.*`,
     `*.min.*`, `dist/`, `build/`, `migrations/`).
  2. **Tests**: `*.test.*`, `*.spec.*`, `__tests__/`, `test/`, `tests/`, `e2e/`.
  3. **Wiring**: barrel files (`index.ts|tsx|js|jsx|mjs|cjs`), entry points
     (`server.*`, `app.*`, `main.*` with a JS/TS extension), config files (`config.*` and
     `*.config.*` with a JS/TS, JSON, YAML or TOML extension), `.env.example`, `package.json`,
     `tsconfig*.json`, `Dockerfile`, `docker-compose*.yml`, anything under `.github/` or
     `.claude/`.
  4. **Docs**: `*.md`, `*.mdx`, `*.rst`, `*.txt` files, anything under `docs/`, `LICENSE*`,
     `CHANGELOG*`.
  5. **Core logic**: everything else.
- Every pattern and threshold lives in one constants file next to the classifier.
- Path-only classification cannot see file contents: an `index.ts` that holds real logic is
  still Wiring.
- Ambiguous and edge-case paths and their expected role:

  | Path | Role | Why |
  |---|---|---|
  | `src/lib/index.ts` (with logic) | wiring | barrel name; contents are not read |
  | `src/config.ts` | wiring | `config.*` with a code extension |
  | `vite.config.ts` | wiring | `*.config.*` |
  | `docs/config.md` | docs | `config.*` needs a code/JSON/YAML/TOML extension |
  | `src/__snapshots__/a.test.ts.snap` | boilerplate | boilerplate is checked before tests |
  | `src/ui/Button.snap` | boilerplate | `*.snap` |
  | `pnpm-lock.yaml` | boilerplate | lock file |
  | `docs/guide.md` | docs | `*.md` |
  | `docs/foo.test.md` | tests | tests is checked before docs |
  | `CHANGELOG.md` | docs | `CHANGELOG*` |
  | `.github/workflows/ci.yml` | wiring | under `.github/` |
  | `.github/README.md` | wiring | wiring is checked before docs |
  | `.claude/agents/x.md` | wiring | under `.claude/` |
  | `.claude/settings.json` | wiring | under `.claude/` |
  | `e2e/specs/checkout.flow.json` | tests | under `e2e/` |
  | `e2e/README.md` | tests | tests is checked before docs |
  | `server/src/db/migrations/0001_init.sql` | boilerplate | under `migrations/` |
  | `src/api.generated.ts` | boilerplate | `*.generated.*` |
  | `dist/x.js` | boilerplate | under `dist/` |
  | `packages/foo/README.md` | docs | `*.md` in a nested folder |
  | `src/server.ts` | wiring | entry point |
  | `src/builder.ts` | core | `build` must be a whole directory segment |
  | `src/billing.ts` | core | no rule matches |

### Findings on the diff
- Findings come from every review on the PR (`GET /pulls/:id/reviews`, the same data as the
  Findings tab), excluding findings that were dismissed.
- **File chip:** a file with at least one finding shows, right after its path, one chip: the
  icon of its most severe finding in that severity's colour, plus the file's total finding
  count (for example `⚠ 2`). One chip per file, not one per severity (matches the mock).
  Unlike the section count, the file chip counts findings.
- Each rendered diff line whose new-side line number lies in a finding's
  `start_line`–`end_line` range gets a coloured left bar **and a full-row tint** in the
  severity colour: red for critical, amber for warning, blue for suggestion. The UI calls
  critical findings "blocker". When several findings cover one line, the most severe sets
  the bar and tint.
- **Line icons:** the first rendered line of each finding's range shows, at its right edge,
  one icon button per finding anchored there (most severe first). Each button's accessible
  name is "<severity>: <finding title>" and it reports `aria-expanded`.
- **Inline finding card:** clicking a line icon opens the finding card directly under that
  line, inside the diff. It is the same card as the Agent runs tab: severity icon, title,
  category chip, `file:start-end`, confidence, rationale, "Suggested fix", and the card's
  actions (**Accept**, **Dismiss**), plus a collapse caret. Clicking the icon again or the
  card header closes it. Several cards can be open at once, on the same or different lines.
- Card actions behave exactly as in the Agent runs tab (`POST /findings/:id/accept|dismiss`).
  After the action, the PR's reviews are refetched: a dismissed finding loses its bar, tint,
  icon, card, and its share of the file chip and section counts; an accepted finding keeps
  its markers and its card shows "accepted".
- Deleted (old-side) lines never carry a marker: findings cite new-side line numbers
  (the grounding gate checks new-side lines only).
- A finding whose range matches no rendered line (for example a full-file finding, or a
  file without patch text) still counts in the file chip and the section count, but has no
  line icon and no inline card. It stays reachable from the Agent runs tab.

### Initial expansion
- By role only (user decision, 2026-12-06): files whose role is **Core logic** or **Tests**
  start expanded; **Wiring**, **Docs** and **Boilerplate** files start collapsed. Exception:
  a file with at least one non-dismissed finding always starts expanded, whatever its role.
- Exception 2 (security review, 2026-12-07): a **sensitive** file always starts expanded,
  whatever its role. Sensitive means the path is under `.github/` (CI workflows) or `.claude/`
  (agent, hook and settings config): a PR author could otherwise hide a change there in a
  collapsed Wiring section. The server marks these files with `sensitive: true`.
- File size has no effect: a large Core logic file starts expanded and a one-line Docs file
  starts collapsed. The viewer's "200 or fewer changed lines" rule does not apply on this tab.
- The same rule applies in Original order (by each file's role). The user can still open or
  close any file.

### API (server)
- `GET /pulls/:id/smart-diff` → `SmartDiffResponse` (`vendor/shared/contracts/review-api.ts`).
  Built from the PR's stored files (`pr_files`: path, additions, deletions) with the
  reviewer-core classifier. No LLM call, no GitHub call.
- `groups` are in role order (core, tests, wiring, docs, boilerplate), empty groups omitted,
  files in stored order within a group.
- Per file: `pseudocode_summary` is `null` (per-file summaries are out of scope) and
  `finding_lines` is `[]` (findings come from `GET /pulls/:id/reviews`; this keeps the
  response independent of finding actions).
- `split_suggestion`: `total_lines` is the sum of additions and deletions, `too_big` is true
  when `total_lines` exceeds the threshold in the classifier's constants file (400),
  `proposed_splits` is `[]`.
- Per file: `sensitive` is `true` for paths under `.github/` or `.claude/`, else `false`
  (the list lives in the classifier's constants file).
- An unknown PR id, or a PR in another workspace, returns 404. A malformed id returns 422.
- `SmartDiffRole` is `core | tests | wiring | docs | boilerplate`.

## Acceptance criteria
- [ ] AC1: Given a PR with files of several roles, when the Files changed tab opens, then "Smart order" is pressed and the files appear under group headers in the order Core logic, Tests, Wiring, Docs, Boilerplate, with empty groups omitted.
- [ ] AC2: Given Smart order, when the tab renders, then each group header shows its name, subtitle and file count, and the "REVIEWER-ORDERED DIFF" header shows "N files · +A −D" totals.
- [ ] AC3: Given Smart order, when "Original order" is clicked, then the group headers disappear and the files render in API order; clicking "Smart order" restores the groups.
- [ ] AC4 (changed): Given each path in the edge-case table under "Classification", when classified, then it gets the role in the table, using the rule order boilerplate → tests → wiring → docs → core.
- [ ] AC5: Given a non-dismissed warning finding on `src/a.ts` lines 3–4, when the diff renders, then the `src/a.ts` header shows a warning chip with count 1, new-side lines 3 and 4 have an amber bar and amber row tint, line 3 shows one finding icon button named "warning: <title>", and line 4 shows none.
- [ ] AC6: Given a critical and a suggestion finding on the same line, when the diff renders, then that line has the red bar and tint, shows two icon buttons with the blocker first, and the file chip shows the blocker icon with count 2.
- [ ] AC7: Given a dismissed finding, when the diff renders, then it adds no chip, section count, bar, tint or icon.
- [ ] AC8 (changed): Given a PR with a GitHub comment and a finding, and an open finding card, when "Hide comments & findings" is clicked, then no comment, chip, section count, bar, tint, icon or finding card is rendered and the files keep their expansion; when "Show comments & findings" is clicked, the comment and markers return and no card is open.
- [ ] AC9: Given a PR with `src/billing.ts` (core), `src/a.test.ts` (tests), `src/server.ts` (wiring, no findings), `src/config.ts` (wiring, one finding), `README.md` (docs) and `pnpm-lock.yaml` (boilerplate), when the tab opens in either order, then `src/billing.ts`, `src/a.test.ts` and `src/config.ts` are expanded and `src/server.ts`, `README.md` and `pnpm-lock.yaml` are collapsed.
- [ ] AC10 (changed): Given a PR with no GitHub comments and no findings, when the tab opens, then no comments & findings button is shown and files expand by role only (Core logic and Tests expanded, the rest collapsed).
- [ ] AC11 (changed): Given a finding whose range covers only a deleted line or no rendered line, when the diff renders, then the file chip counts it, the section shows "1 file with findings", and no line marker or line icon is rendered for it.
- [ ] AC12: Given Smart order, when a section's chevron button (`aria-expanded="true"`) is clicked, then that section's file cards are not rendered, its header stays, the button reports `aria-expanded="false"`, and other sections are unchanged; clicking it again renders the cards again.
- [ ] AC13: Given a Wiring section whose files start collapsed, when its "Expand all files" button is clicked, then every file in that section is expanded and the button becomes "Collapse all files"; clicking it collapses every file in that section; files in other sections keep their state.
- [ ] AC14 (changed): Given a Core logic section with two files, one with a critical and a warning finding and one with a warning finding plus a dismissed critical finding, when the tab renders, then its header shows a red dot with "2 files with findings" before the file count, the first file's chip still shows count 2, and a section with no findings shows no count.
- [ ] AC15: Given a finding with a rendered line, when its line icon is clicked, then the finding card (title, category, `file:start-end`, confidence, rationale, Suggested fix, Accept, Dismiss) renders directly under that line and the icon reports `aria-expanded="true"`; clicking the icon again or the card header closes it; two different findings' cards can be open at the same time. This holds in both orders.
- [ ] AC16: Given an open inline finding card, when Dismiss is clicked, then the same finding action as the Agent runs tab is sent (`dismiss` for that finding id and PR) and the PR's reviews are refetched; once the refetched data has the finding dismissed, its bar, tint, icon and card are gone and the file chip and section counts drop.
- [ ] AC17: Given an open inline finding card, when Accept is clicked, then the `accept` action is sent for that finding id and PR, and after the refetch the line keeps its markers.
- [ ] AC18: Given a PR with a 500-line core file, a 1-line wiring file, a 1-line docs file and a 1-line boilerplate file, none with findings, when the tab opens, then the core file is expanded and the wiring, docs and boilerplate files are collapsed.
- [ ] AC19: Given the server classifies a path differently from what its name suggests (for example `src/odd.ts` as docs), when the tab renders in Smart order, then the file appears under Docs and starts collapsed; a file missing from the response appears under Core logic.
- [ ] AC20: Given the smart diff request is still loading, when the tab renders, then a loading placeholder is shown and no file card is rendered.
- [ ] AC21: Given the smart diff request failed, when the tab renders, then the files render in Original order without group headers, "Smart order" is disabled, the "smart order unavailable" note is shown, and only files with findings are expanded.
- [ ] AC22: Given a PR with a GitHub comment and no findings, when the tab opens, then "Hide comments & findings" is shown and the comment is visible.
- [ ] AC23: Given comments & findings are hidden, when an inline comment is posted successfully, then the button reads "Hide comments & findings", comments and finding markers are visible, and no finding card is open.
- [ ] AC24 (server): Given a PR whose `pr_files` hold `src/billing.ts` (+10 −2), `src/a.test.ts`, `README.md` and `pnpm-lock.yaml`, when `GET /pulls/:id/smart-diff` is called, then it returns 200 with groups core, tests, docs, boilerplate in that order, the stored additions and deletions, `pseudocode_summary: null`, `finding_lines: []`, and `split_suggestion` with the summed `total_lines`, `too_big` false and no proposed splits; a PR over 400 changed lines has `too_big` true.
- [ ] AC25 (server): Given a PR in another workspace, or an unknown PR id, when `GET /pulls/:id/smart-diff` is called, then it returns 404; a non-UUID id returns 422.

- [ ] AC26: Given a PR with `.github/workflows/ci.yml` and `.claude/settings.json` (wiring, no findings) and `src/server.ts` (wiring, no findings), when the tab opens in either order, then both sensitive files are expanded and `src/server.ts` is collapsed.
- [ ] AC27 (server): Given a PR whose `pr_files` hold `.github/workflows/ci.yml` and `src/a.ts`, when `GET /pulls/:id/smart-diff` is called, then the workflow file has `sensitive: true` and `src/a.ts` has `sensitive: false`.

## Known limits
- Roles are a display hint from the file path, which the PR author controls. Logic placed in a
  `build/`, `dist/` or `generated/` folder is grouped as Boilerplate and starts collapsed unless
  it has a finding. Reviews, grounding and scores never depend on roles.
- Smart-diff responses are not keyed to the PR head; a file added by a re-import shows under
  Core logic until the data reloads.

## Out of scope
- Per-file LLM "✨ summary" badge and the "What this does: …" line (`pseudocode_summary` stays `null`).
- Computing `proposed_splits` and showing a split suggestion in the UI.
- Using the classifier as a filter before prompt assembly (the classifier only has to be usable from reviewer-core).
- Filling `finding_lines` from findings.
- Keeping the order, comments & findings, section or expand-all choice after reload.
- **Learn, Thread and "Turn into eval case"** actions on the finding card: the Agent runs card
  offers only Accept and Dismiss today, and the server exposes only `accept` and `dismiss`
  finding routes. Adding them is a separate feature for both tabs.
- Opening findings that match no rendered line from the file chip.
- Overview, Intent and Blast-radius cards; milestones M1–M8.
