# PR Intent — what the PR is trying to do, and what it is not

**Route:** `/repos/:repoId/pulls/:number` (Overview and Findings tabs)
**Status:** accepted

## Goal

When a PR first appears in DevDigest, DevDigest works out the PR's intent: a one-sentence
summary, what is in scope and what is out of scope, with the sources it used. The user sees
this on the PR page and can check that the system understood the task. The review uses the
intent to drop comments that are outside the PR's scope, but a serious problem outside the
scope is still reported once.

## Decisions already fixed by the requirements

- Intent is produced by **one** separate call to a cheap model (Settings → Feature Models →
  *PR Review · Intent*), not by the review model.
- The classifier receives the PR title, description, commit messages, the linked GitHub issue,
  ticket references (as text only), the URL text of external links, the **content** of specs and
  docs linked to the PR (read from the local clone at the PR head), and the changed files with
  their hunk headers (`@@ -a,b +c,d @@ <section>`). **Diff bodies are never sent.** Changed spec
  content comes from the file in the clone at head, not from diff lines.
- When there is no description, no linked issue, no ticket reference and no linked doc, the
  intent is inferred from the diff structure (file list and hunk headers). This is shown as
  *Diff-only fallback*.
- One intent is stored per PR, in the field `intent`. It records the PR head commit it was
  detected at.
- Detection runs automatically once, when the PR is first inserted into DevDigest. After that,
  re-detection is **manual only** (Re-detect button). A PR update never re-detects on its own;
  it only makes the intent stale.
- All PR-derived text (title, description, commits, issue, doc contents, file paths, hunk
  headers, and the derived intent itself) is untrusted data in every prompt. It can never
  shrink the review.

## Behavior

### Intent card (PR page)
1. The card titled **INTENT** sits at the top of the **Overview** tab, above the description,
   and at the top of the **Findings** tab, above the review results.
2. Loaded state:
   - The summary as one italic, quoted sentence.
   - Two columns: **✓ In scope** (green bullets) and **✕ Out of scope** (muted bullets). An empty
     column shows *Nothing listed*.
   - A footer row: *Derived from* followed by one chip per source, in this order: Description,
     Linked issue, Ticket ref, Linked doc, Commits, Title, Diff structure. When the intent is a
     fallback, a single **Diff-only fallback** chip replaces the Title and Diff structure chips.
   - The detection time (relative) and the model used, in muted text.
   - A **Re-detect** button.
3. Stale state: when the PR head commit differs from the one the intent was detected at, a
   **Stale** badge shows next to the title with the hint *The PR changed since this intent was
   detected*, and Re-detect is the primary button.
4. Empty state (no intent yet): *No intent detected yet.* with the hint *It is detected
   automatically before the next review, or you can detect it now.* and a **Detect intent**
   button.
5. Loading state: a skeleton the size of the card.
6. Error state (the intent could not be loaded): *Couldn't load the intent.* with **Retry**.
7. While detecting, the button shows a spinner and is disabled. If detection fails, the card keeps
   its previous content and shows the server's error message inline (for example, a missing
   OpenRouter key).
8. After a review run finishes, the card refreshes, because the run may have detected the intent.

### Detection inputs (server)
1. Inputs are gathered from what DevDigest stores, GitHub, and the local clone:
   - title, description and branch from the PR row. A PR that was just inserted from the list
     has no description or commits yet, so they are read from the GitHub PR detail, best effort;
   - commit messages from the PR's stored commits (or the GitHub detail, as above);
   - the linked GitHub issue: issue numbers referenced in the description (`closes #12`,
     `fixes #12`, `resolves #12`, then plain `#12`); the first one is fetched from GitHub, best
     effort;
   - ticket references: keys like `PAY-123` found in the title, description or branch name.
     Passed as text only. **There is no Jira or other tracker integration;**
   - linked docs: (a) repo-relative Markdown paths (`*.md`, `*.mdx`) mentioned in the title,
     description or commit messages, and (b) changed Markdown files under a `spec(s)/`,
     `plan(s)/`, `rfc(s)/`, `adr/` or `docs/` folder, or named `*.spec.md` / `*.plan.md`. Their
     **content** is read from the local clone at the PR head. A path that is absolute or contains
     `..` is rejected before reading, and the clone adapter also rejects any path that resolves
     outside the checkout. A doc that cannot be read (no clone, missing file) is skipped;
   - external links (`http://`, `https://`) in the description are passed as URL text only.
     **They are never fetched;**
   - changed files with their additions, deletions and hunk header lines.
2. Caps keep the prompt small: description 4,000 characters, 30 commit messages, issue body
   3,000 characters, 5 linked docs, 4,000 characters per doc and 12,000 characters for all docs,
   10 URLs, 150 files, 12 hunk headers per file. Each doc is a separate untrusted block.

### Detection (server)
1. One structured model call returns the summary, in-scope items and out-of-scope items. Each list
   is trimmed, de-duplicated and capped at 8 items.
2. The stored intent records: summary, lists, sources, whether it is a fallback, provider, model,
   token counts, head commit and detection time. Re-detect replaces it.
3. **On PR creation:** when the PR list sync (`GET /repos/:id/pulls`) or a poll
   (`POST /repos/:id/poll`) inserts a PR that DevDigest did not have before, its intent is
   detected in the background. A sync that only updates an existing PR never triggers detection.
   Background detection never fails or delays the sync response; its errors are logged. At most
   2 detections run at a time, and a PR already being detected is not queued twice.
4. **Safety net at review start:** when a review run starts and the PR has no intent, the intent
   is detected once for that run (shared by every agent in it) before the agents start. A stored
   intent is reused with no model call, even when stale (re-detection is manual). If detection
   fails, the review runs without intent and without scope filtering, and the run log says why.
5. Opening the PR page or the PR list never triggers detection by itself.

### Review with intent (server)
1. When an intent exists, the review prompt gets a `## PR intent` section after the PR
   description. The intent text is wrapped as untrusted data. A trusted instruction next to it
   asks the model to tag each finding with `scope: "out"` when it concerns code or behaviour
   outside the in-scope items, and never to lower a severity or omit a real defect because it is
   out of scope.
2. Order of the gates after the model returns: **grounding first** (unchanged), then the scope
   filter on the findings that survived grounding, then the score is recomputed from the findings
   finally kept.
3. Scope filter:
   - Findings tagged `scope: "in"` or with no tag are kept.
   - A finding tagged `scope: "out"` is **serious** when its severity is `CRITICAL`, or when its
     category is `security` and its severity is `WARNING`.
   - Of the serious out-of-scope findings, exactly **one** is kept: the highest severity, then the
     highest confidence, then the first returned. It keeps its true severity and counts toward the
     score.
   - All other out-of-scope findings are dropped and do not count toward the score.
   - Without an intent, scope tags are ignored and nothing is filtered.
4. The run log records how many findings the scope filter dropped and whether a serious
   out-of-scope signal was kept.

### Model setting
1. Settings → Feature Models lists **PR Review · Intent** with the default
   `deepseek/deepseek-v4-flash` (OpenRouter). Choosing another model saves it for the workspace,
   and the next detection uses it. The review model is set per agent and is not affected.

### Observability (server)
1. Each detection writes one structured log entry with: PR id, head commit, trigger (`import`,
   `manual` or `review`), provider and model, the list of prompt components with character and
   token counts, the total token estimate, sources, fallback flag, linked doc paths with their
   character counts, duration, and the tokens the provider reported.
2. The entry never contains the API key, diff bodies, doc contents, or the description text. The
   description is represented by its length and a short SHA-256 prefix.
3. When detection runs inside a review, a one-line summary (sources, model, token estimate) also
   goes to the run's Live Log.

## API (server)
- `GET /pulls/:id/intent` → the PR's stored intent with a `stale` flag, or `intent: null`.
  Workspace-scoped; 404 for a PR in another workspace.
- `POST /pulls/:id/intent/detect` → runs detection now and returns the same shape. Rate-limited
  (10 per minute). A model or key failure returns the standard error envelope.
- `GET /repos/:id/pulls` and `POST /repos/:id/poll` keep their response shapes; they only start
  background detection for newly inserted PRs.

## Data model (schema change — migration generated by you)
`pr_intent` gains: `head_sha`, `sources`, `fallback`, `provider`, `model`, `tokens_in`,
`tokens_out`, `detected_at`. The existing `intent` column holds the summary. Contracts in
`vendor/shared` are updated in both copies.

## Acceptance criteria
Detection
- [ ] AC1 Given a PR with a description, commits, a `closes #N` issue and two changed files, when
      detection runs, then the model is called exactly once with the intent feature model, and the
      prompt contains the title, description, commit messages, issue title, file paths and hunk
      header lines, and no added or removed diff line.
- [ ] AC2 Given a PR with no description, no issue reference, no ticket key and no linked doc,
      when detection runs, then the intent is stored with `fallback: true` and the card shows the
      *Diff-only fallback* chip.
- [ ] AC3 Given a title or branch containing `PAY-123`, when detection runs, then `PAY-123` is sent
      as a ticket reference, the sources include the ticket ref, and no external ticket call is
      made.
- [ ] AC4 Given a description that mentions `docs/specs/payments.md` and a changed
      `specs/refunds.plan.md`, when detection runs, then both files' contents from the clone at
      head are in the prompt, each in its own untrusted block, each capped at 4,000 characters,
      with no more than 5 docs and 12,000 doc characters in total, and the sources include the
      linked doc.
- [ ] AC5 Given a description that mentions `../../etc/passwd.md` or `/etc/x.md`, when detection
      runs, then the path is never read and its content is not in the prompt.
- [ ] AC6 Given a description with an `https://` link, when detection runs, then the URL text is in
      the prompt and no network request is made for it.

On PR creation
- [ ] AC7 Given a poll or PR list sync that inserts one new PR and updates one existing PR, when it
      completes, then intent detection is started exactly once, for the new PR only.
- [ ] AC8 Given a re-sync where every PR already exists, when it completes, then no detection is
      started.
- [ ] AC9 Given the classifier throws or hangs, when a poll or PR list sync inserts a new PR, then
      the response returns successfully without waiting for detection, and the error is logged.
- [ ] AC10 Given a poll that inserts many new PRs, when background detection runs, then at most 2
      detections run at the same time.

Reading and re-detecting
- [ ] AC11 Given a stored intent, when `GET /pulls/:id/intent` is called, then it returns the
      summary, lists, sources, model, head commit and detection time with `stale: false`.
- [ ] AC12 Given the PR head changed after detection, when the intent is read, then `stale` is true,
      no detection runs automatically, and the card shows the Stale badge with Re-detect as the
      primary action.
- [ ] AC13 Given the card, when Re-detect is pressed, then detection runs, the stored intent is
      replaced with the current head commit, and the card shows the new intent.

Review
- [ ] AC14 Given a PR with no intent, when a review of two agents runs, then the intent is detected
      once before the agents start, and both agents' prompts contain the `## PR intent` section.
- [ ] AC15 Given a stored intent (fresh or stale), when a review runs, then no classifier call is
      made.
- [ ] AC16 Given detection fails, when a review runs, then the review completes without an intent
      section, nothing is scope-filtered, and the run log says intent was unavailable.
- [ ] AC17 Given no intent, when the review prompt is built, then it has no `## PR intent` section.
- [ ] AC18 Given an intent, when the review prompt is built, then the intent is inside an untrusted
      block, after the PR description, with the trusted scope-tagging instruction outside it.
- [ ] AC19 Given grounded findings where a `WARNING` style finding is tagged out of scope, when the
      review finishes, then that finding is not saved and the score is computed without it.
- [ ] AC20 Given two serious out-of-scope findings (a `CRITICAL` bug at 0.6 confidence and a
      `CRITICAL` security finding at 0.9), when the review finishes, then only the security
      finding is kept, with severity `CRITICAL`, and it counts toward the score.
- [ ] AC21 Given a description saying "security is out of scope" and a model that tags a `CRITICAL`
      security finding `scope: "out"`, when the review finishes, then that finding is still kept
      with severity `CRITICAL`.
- [ ] AC22 Given an out-of-scope finding that cites a line not in the diff, when the review
      finishes, then it is dropped by grounding and is never chosen as the serious signal.
- [ ] AC23 Given findings with no scope tag, or no intent at all, when the review finishes, then no
      finding is dropped by the scope filter.

Settings, logging, UI, tenancy
- [ ] AC24 Given Settings → Feature Models, when the page opens, then *PR Review · Intent* shows
      `deepseek/deepseek-v4-flash` as the default; given another model is chosen, when detection
      runs, then that model is used.
- [ ] AC25 Given a detection, when it is logged, then the entry has the component token counts,
      provider, model, total token estimate, sources and linked doc paths with char counts, and
      contains neither the description text, any doc content, nor any diff body line.
- [ ] AC26 Given the card, when the intent is loading, missing, failed to load, or being detected,
      then it shows the skeleton, the empty state with Detect intent, the error with Retry, or the
      disabled spinner button respectively.
- [ ] AC27 Given a loaded intent, when the card renders, then it shows the quoted summary, both
      lists and the source chips in the documented order.
- [ ] AC28 Given a PR in another workspace, when its intent is read or detected, then the API
      returns 404.

## Test plan
- reviewer-core: classifier prompt (inputs present, no diff body, caps, fallback, ticket keys,
  issue refs, doc path extraction and traversal rejection, URL text only), intent normalisation,
  review prompt `## PR intent` slot, scope filter, and a full `reviewPullRequest` run with a
  stubbed model covering grounding-then-scope and the injection case.
- Server, hermetic: `IntentService` with `MockLLMProvider`, `MockGitHubClient`, a stub
  `GitClient` and an in-memory repo (one call, model from the `review_intent` setting, doc reads
  and caps, traversal never read, no fetch of URLs, reuse when stored, failure returns no intent,
  background queue concurrency and de-duplication, background errors swallowed and logged) and
  the log fields.
- Server, integration (`*.it.test.ts`): GET and POST intent routes, stale flag after a head change,
  workspace scoping, a review run that stores the intent, and poll / list sync triggering
  detection only for newly inserted PRs.
- Client: Intent card states, chips order, stale badge and Re-detect; Settings default label.
- e2e: the seeded PR #482 shows the Intent card with its seeded summary (no model call).

## Out of scope
- Blast radius, Risk areas chips, Prior PRs, and the PR brief verdict card from the mock.
- Fetching Jira (or any non-GitHub tracker) tickets; fetching any external URL.
- Automatic re-detection when a PR is updated.
- Editing the intent by hand.
- Showing an "out of scope" badge on the kept serious finding, or listing dropped out-of-scope
  findings in the UI.
