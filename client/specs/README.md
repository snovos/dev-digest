# client specs

Feature specifications for the **studio** UI: what each screen must do, its
acceptance criteria, and its edge cases. Specs describe the intended behavior;
the code and the tests are how that behavior is checked.

For how the app is built and run, see [`../docs/README.md`](../docs/README.md)
and [`../README.md`](../README.md). For agent rules, see [`../AGENTS.md`](../AGENTS.md).

## What belongs here

- One spec per feature or screen, for example the PR list, the diff view, or the agent editor.
- Each spec states the **goal**, the **user-visible behavior**, **acceptance criteria**,
  and **out of scope** items.
- Behavior the API must provide, referenced by endpoint, not re-specified.

## What does not belong here

- Setup and architecture → `docs/`
- Dated decisions and gotchas → `../insights.md`
- Implementation detail that will change with the code

## Template

```markdown
# <Feature name>

**Route:** `/repos/:repoId/pulls`
**Status:** draft | accepted | shipped

## Goal
One or two sentences on what the user can do after this ships.

## Behavior
- What the user sees and does, in order.

## Acceptance criteria
- [ ] Given …, when …, then …

## Out of scope
- …
```

## Index

_Empty for now. Add a line per spec as it is written, for example:_
- `pr-list.md` — PR list per repo, filters, import
- `review-run.md` — running and reading an agent review
- `cost-badge.md` — cost per run and per PR in the PR list, Agent runs card and run drawer
- `findings-counters.md` — per-severity findings counters on the PR list and Agent runs card, and the findings modal
- `review-run-severity-filter.md` — single-select severity pills that filter one review run's findings
- `pr-intent.md` — PR intent card (summary, in/out of scope, sources, stale, re-detect), detection on PR import from title/description/commits/issue/linked docs, intent-aware review scope filter, intent model setting
- `smart-diff.md` — Files changed tab: smart (server-classified roles via `GET /pulls/:id/smart-diff`, collapsible sections) vs original file order, files-with-findings section counts, file chips, line bars, tints and finding icons, inline finding cards with Accept/Dismiss, one show/hide comments & findings toggle, `.github/` and `.claude/` files always start expanded
