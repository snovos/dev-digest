# Conventions — extract house rules into a skill

**Route:** `/conventions` (Skills Lab nav, between Agents and Eval Dashboard in the design)
**Status:** accepted (v4) — layout from the design mocks (`conventions_01.png`, `conventions_02.png`).

## Goal

The user scans the active repo for its coding conventions. Each proposed convention shows the
code that proves it, links to that code on GitHub, and can be edited, accepted or rejected.
Accepted conventions become a normal skill that can be linked to an agent and used in reviews.
Rejected conventions are kept as rejected and never go into a skill.

## Decisions already fixed by the requirements

- Candidate files come from `repoIntel.getConventionSamples(repoId, n)`. Nothing else picks files.
- The scan makes **exactly one** model call. Parsing, proof checks and saving are code.
- A candidate without proof is dropped **by code**, with no model call. Proof means the cited
  snippet is found in the cited sampled file (see Scan, step 4).
- Every convention shows its snippet. Clicking the convention's file link opens that file on
  GitHub at the cited lines.
- The convention's rule text can be edited.
- All accepted conventions of a repo are combined into **one** skill.
- A re-scan is a **full reset**: every convention of the repo is deleted, then the scan runs.
- Accept and Reject **toggle freely**, as in the mock. **Deselect all** moves every accepted
  convention back to pending. Re-scan still resets everything.
- Sample size is 12 files, each capped at about 200 lines.

## Behavior

### Page (mock `conventions_01.png`)
1. A **Conventions** item is added to the Skills Lab nav, under Agents. The page works on the
   active repo (the repo picker in the sidebar).
2. Heading: *Conventions in* followed by the repo name in accent mono (for example
   `payments-api`). Subtitle: *Detected from N sample files · last scan <relative time>*, where N
   is the real number of files sampled in the last scan.
3. Top right: **Re-scan**, shown once a scan exists. Before the first scan the empty state's
   **Run extraction** button is the only scan action.
4. Toolbar above the cards: **Deselect all** (moves every accepted convention back to pending;
   disabled when none is accepted), the count *X of Y accepted*, and the primary **Create skill**
   button on the right. Create skill is disabled when nothing is accepted.
5. Before the first scan the page shows **only** the empty state, centred, with no heading or
   toolbar: the conventions icon, *No conventions extracted yet*, *Scan the repo to surface
   house-rules — naming, error handling, structure — each backed by evidence you can turn into a
   Skill.*, and a **+ Run extraction** button.
4. If the repo is not indexed (no samples), the scan is refused with *Index the repo first*
   and no model call is made.

### Scan (server)
1. `samples = repoIntel.getConventionSamples(repoId, N)` with N = 12.
2. Each sample is read from the clone with `readContainedFile`. Unreadable files are skipped.
   Each file is truncated to a per-file budget so the prompt stays bounded.
3. **One** structured model call (`completeStructured`) with the `conventions` feature model
   (Settings → Feature Models). The sampled files are passed as untrusted, delimiter-wrapped
   data. The model returns candidates: rule text, the evidence file path, a snippet copied
   from that file, and a confidence 0–1.
4. Proof check, in code, per candidate. The candidate is **dropped** when:
   - the evidence path is not one of the sampled files, or
   - the snippet is empty, or is not found in that file's content (compared line by line,
     ignoring leading and trailing whitespace on each line).
   When it is found, the server records the real start and end line, and the stored snippet
   is the text taken **from the file**, not the model's copy.
5. Surviving candidates are saved as **pending** with the indexed commit SHA. Duplicate rules
   in one scan are kept once.
6. The response reports: files sampled, candidates returned by the model, candidates dropped
   for missing proof, and candidates saved.
7. Re-scan is a full reset: all of the repo's conventions (pending, accepted, rejected) are
   deleted before the new ones are saved. The **Re-scan** button asks for confirmation in an in-app
   dialog (never a browser prompt) when any convention has been accepted or rejected. The repo's conventions skill is not touched until the user
   presses **Update skill**.

### Convention card (mock `conventions_01.png`)
1. Layout: rule text in bold italic at the top; under it the snippet block; under that a
   **Confidence** bar with its percent; the actions in a column on the right.
2. Snippet block: a header with `path:start-end` and a copy button, then the code lines.
3. The `path:start-end` header is a link to
   `github.com/<owner>/<repo>/blob/<commit sha>/<path>#L<start>-L<end>`, opened in a new tab.
   The copy button copies the snippet text.
4. Confidence bar colour: green at 80% and above, amber from 50% to 79%, red below 50%.
5. Status is shown by the card's left border and the action buttons: an accepted card has a
   green left border and a filled **Accepted** button; a rejected card is dimmed.
6. **Edit** (a pencil beside the rule) turns the rule text into a text field; Save stores it,
   Cancel discards it.
   Allowed on pending and accepted conventions, not on rejected ones. The snippet and the file
   link are not editable.
7. Every card shows both buttons: **Accept** is a positive (green) button and **Reject** a destructive
   one, whatever the status. Accept reads **Accepted** once chosen; pressing it again moves the
   convention back to pending. Reject reads **Rejected** once chosen (card dimmed); pressing it
   again moves it back to pending. Choosing one replaces the other.

### Skill (mock `conventions_02.png`)
1. **Create skill** opens the *Create skill from conventions* dialog, prefilled from all of the
   repo's **accepted** conventions. Rejected and pending conventions are never included.
2. A banner reads *Merged from N accepted conventions in `<repo>`. Everything below is editable
   before you save.*
3. Fields, all editable: **Name** (default `<repo-name>-conventions`), **Description** (default
   *N house conventions extracted from `<repo>`*), **Type** (default `convention`), **Enabled**
   (default on, hint: *Whether this block is added to agents' prompts*), and **Skill body** in
   the same editor as the skill Config tab (file name, unsaved badge, token count).
4. The default body is built in code (no model call):
   ```
   # <repo-name>-conventions

   House conventions for `<repo>`. Flag changes that violate any rule below and cite the
   offending `file:line`.

   ## <convention short name>
   <rule text>

   Detected in `<path>:<start>-<end>`:
   ```<language>
   <snippet>
   ```
   ```
   One `##` section per accepted convention, in the order shown on the page. The short name is a
   kebab-case label the model returns with each candidate (for example `async-await-then-chains`);
   when it is missing, it is derived from the rule text.
5. Footer: *Saved as v1 · added to Skills Lab* (or *Saved as vN* when updating), **Cancel**, and
   **Create skill**.
6. Save creates the skill as published version 1 with source `extracted`, so it can be linked to
   an agent at once. If a skill with that name already exists, the dialog says so and Save
   publishes a new version of it instead (button: **Update skill**).
7. After saving, the Skills page opens with the new skill selected in the split view. Linking to agents and use in
   reviews work as for any other skill.

## API (server)
- `GET /repos/:id/conventions` → conventions for the repo, newest scan first, plus counts.
- `POST /repos/:id/conventions/scan` → runs a scan; returns the counts above and the saved candidates.
- `PATCH /conventions/:id` → `{ rule?, status? }`. Workspace-scoped; 404 for another workspace.
  `status` can be set to any of `pending`, `accepted`, `rejected`. A `rule` edit on a rejected
  convention is a 409.
- `POST /repos/:id/conventions/deselect-all` → every accepted convention of the repo becomes pending.
- `GET /repos/:id/conventions/skill-draft` → the prefilled dialog values (name, description,
  type, enabled, body) built from accepted conventions, plus whether that skill already exists
  and its next version number; 409 when none are accepted.
- `POST /repos/:id/conventions/skill` → `{ name, description, type, enabled, body }`. Creates
  the skill as v1, or publishes a new version when the name already exists. 409 when none are
  accepted.

## Data model (schema change — migration generated by you)
`conventions` gains: `status` (`pending | accepted | rejected`, default `pending`), `name`
(short kebab label), `evidence_start_line`, `evidence_end_line`, `commit_sha`, `created_at`.
The repo's scan summary (files sampled, last scan time) is read from the newest convention row's
`created_at` plus a `sampled_files` count stored on each row of that scan. The existing boolean
`accepted` is replaced by `status`. Contracts in `vendor/shared` are updated in
both copies.

## Acceptance criteria
- [ ] Given an indexed repo, when a scan runs, then the model is called exactly once and the
      files sent are exactly those returned by `getConventionSamples`.
- [ ] Given a candidate whose snippet is not in the cited file, or whose file was not sampled,
      when the scan finishes, then the candidate is not saved and is counted as dropped.
- [ ] Given a candidate whose snippet is found, when it is saved, then its stored snippet and line
      range come from the file.
- [ ] Given an unindexed repo, when a scan is requested, then it is refused and no model call is made.
- [ ] Given a convention card, when its file link is clicked, then GitHub opens at that file, at the
      scan's commit, at the cited lines.
- [ ] Given a convention, when its rule is edited and saved, then the new text is stored and shown.
- [ ] Given accepted and rejected conventions, when Create skill runs, then the skill contains only
      the accepted ones.
- [ ] Given the created skill, when it is linked to an agent and a review runs, then its block appears
      in the prompt like any other skill.
- [ ] Given a re-scan, when it finishes, then none of the previous conventions remain, whatever
      their status, and the conventions skill is unchanged until Update skill.
- [ ] Given an accepted convention, when Accepted is pressed again, then it is pending; when Reject
      is pressed, then it is rejected.
- [ ] Given accepted conventions, when Deselect all is pressed, then they are all pending and the
      count reads 0 of Y accepted.
- [ ] Given a rejected convention, when an edit is attempted, then it is refused.
- [ ] Given no accepted conventions, when Create skill is pressed, then it is disabled (server: 409).
- [ ] Given accepted conventions, when Create skill opens, then the dialog is prefilled with the
      default name, description, type, enabled state and body, and every field can be edited.
- [ ] Given the dialog, when Save is pressed, then the skill is saved with the edited values as v1,
      or as the next version when the name already exists.
- [ ] Given a convention card, when the copy button is pressed, then the snippet text is copied.
- [ ] Given confidence values of 91%, 78% and 40%, when the cards render, then the bars are green,
      amber and red.

## Test plan
- Server, hermetic: proof check (path not sampled, snippet missing, whitespace-tolerant match,
  real line numbers), skill body builder, and a scan with the mock LLM asserting one call and
  the sampled file set.
- Server, integration (`*.it.test.ts`): status toggles, deselect all, re-scan resets everything, skill
  create then update publishes v2, workspace scoping.
- Client: card (snippet, GitHub link, edit, accept, reject), page (scan states, counts, create
  vs update skill).

## Out of scope
- Scanning more than one repo at a time, or a repo that is not cloned and indexed.
- Model calls per candidate or per file, and any model-written skill text.
- Editing the snippet or the evidence location.

## Decisions from review
1. All accepted conventions of a repo are combined into a single skill.
2. Re-scan is a full reset of the repo's conventions.
3. Accept and Reject toggle freely and Deselect all resets accepted ones to pending (follows the
   mock; replaces the earlier "final" decision).
4. 12 sampled files, about 200 lines each.
5. `status` replaces the `accepted` boolean; line numbers, commit SHA and `created_at` are added.
   The migration is generated by you.
