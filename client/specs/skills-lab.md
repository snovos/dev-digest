# Skills Lab — skills library and agent linking

**Route:** `/skills` (library), `/agents/:id` → tab **Skills** (linking)
**Status:** draft v2 — decisions from review applied. Remaining open questions at the bottom.

## Goal

A user can create a skill by hand or import one from a Markdown file or a zip archive,
edit it, publish it as a new version, and link it to any number of agents in a chosen
order. When an agent reviews a PR, only the skills that are linked and enabled for that
agent are injected into the prompt, as their own block, in link order. The run trace shows
which skills were used.

Skills are **text configuration only**. A skill body is Markdown read by the model as
guidance. It is never executed, never calls a tool, and never reads files or the network
at review time.

## Decisions taken (from review)

- Sources: **manual** (create from scratch) and **file** import (`.md` or `.zip`).
  Import from URL is out. Community search is deferred (see Out of scope).
- Archive: **`.zip` only**, no tar. One archive may hold **multiple skills**, one skill per
  `.md` file. A single `.md` is a one-skill archive.
- Agent linking **saves on the fly**: checking, unchecking or reordering takes effect
  immediately. There is no Save for linking.
- The **Import** dialog's Save button is the only save for imports. Nothing is saved before it.
- A new **version is released only when a change is published**. Edits are a draft until then.
- Deletion is **in scope**.
- Skill bodies are **trusted workspace config**. Only the diff and PR text are wrapped as
  untrusted data.

## Behavior

### Skills library (`/skills`)
1. Skill cards (layout per the design mock):
   - Top row: an icon tile tinted by type, the skill name in mono, the enable toggle, and a
     trash icon button for **Delete skill**.
   - Description, two lines maximum.
   - Badges: type (`rubric` blue, `convention` green, `security` red, `custom` purple) and
     source with an icon (`Manual` pencil, `Imported` upload, `Extracted` wrench, `Community`
     globe).
   - Footer, separated by a rule: `N agents`, `NN% pull` (runs with the skill ÷ runs of linked
     agents), and `NN% accept` in green. `—` where a figure has no data yet. Same definitions as
     the Stats tab.
2. Search filters cards by name and description.
3. Clicking a card opens that skill in the **right-hand pane**, with the same tabs as the skill
   page: **Config**, **Preview**, **Stats**, **Versions** (order per the design mock). The pane
   header shows the name, type badge, `vN` badge, and Delete. The Preview tab shows the rendered
   published version as the reviewing agent receives it; if a draft has unpublished changes the
   tab says so. The selected skill is kept in `?skill=<id>`, so a newly created skill (Create from
   scratch, or saved from Conventions) opens in this same split view. The skill page at
   `/skills/:id` stays available for direct links.
4. **Add Skill** menu: `Import from file` and `Create from scratch`.
   (`Import from URL` and `Search community skills…` are hidden until a later milestone.)
5. Skill detail tabs, in this order: **Config** (editor), **Preview**, **Stats**, **Versions**.
   The header shows the name, type badge, `vN` badge, an *unpublished changes* badge when the
   draft differs, and a **Delete skill** button. Tab state lives in `?tab=`.

### Skill editor (Config tab, also used by Create from scratch)
- Fields: `name` (required, unique in the workspace, kebab-case), `description`
  (required, one line), `type` (select), `body` (Markdown, required).
- Edits autosave as a **draft** (working copy). They do not change what agents receive.
- A **Publish** button releases a new version. It is enabled only when the draft differs
  from the latest published version.
- Shows an `unsaved draft` marker while the draft differs from the published version.
- Shows the token count of the body beside the editor.

### Publish and versions
1. Publish writes a `skill_versions` row (`skill_id`, `version`, `body`, `description`) and
   increments `skills.version`. Body and description are the draft's at publish time. A change to
   either one is a draft that can be published; versions from before descriptions were versioned
   (`description` null) compare on the body only.
2. Reviews use the **latest published** version only. Draft edits never reach a review.
3. Versions tab (layout per the design mock): newest first, under a "Version history" heading with
   a count badge. Each row is a card: a `vN` chip (accent on the current version), the change note
   with the date below it, then on the right either a green **Current** pill (latest) or a muted
   **Diff** button with **Restore** beside it (older versions). Diff shows the line changes
   from the previous version (the first version has nothing to compare). When a diff is open,
   its button reads **Hide** and collapses the diff.
4. **Restore** publishes the chosen old version's text as a new version right away. The new
   version becomes **Current**, the draft is set to the same text, and reviews use it from the
   next run. The note reads `Restored from vN`. History is never rewritten, so every earlier
   version stays listed.
   History is never rewritten.
5. Each run records the skill version it used, so past runs can be reproduced.

### Stats tab
Shows how the skill is used in reviews. Every figure comes from persisted data; nothing is
estimated.

- **Used by** tile: number of agents linked to the skill. The list below it names each agent
  and links to its editor (**Open**).
- **Runs with skill**: a run of a currently linked agent whose saved trace lists the skill in
  its prompt block (matched by skill name, any version).
- **Pull frequency** tile: runs with the skill ÷ all runs of the agents linked to it (all
  time). Shows `—` when no linked agent has runs.
- **Accept rate** tile (ring): accepted ÷ (accepted + dismissed) findings from runs with the
  skill (all time). Shows `—` when no finding has been decided.
- **Findings (30d)** tile: findings from runs with the skill in the last 30 days.
- **Findings by category** donut: count of findings from runs with the skill (all time), one
  segment per category. Dollar amounts from the mockup are out of scope: findings carry no
  cost.

### Import (file or zip)
1. The user picks a `.md` file or a `.zip` archive.
2. For a `.md` file, the server parses it into one draft skill. Name comes from the first
   `#` heading when the name field is blank. Type defaults to `custom`.
3. For a `.zip`, the server parses every `.md` entry as one draft skill. Entries that fail
   to parse are listed as errors and are not imported; the rest are still offered.
4. The dialog lists the draft skills with a checkbox per skill (all checked by default),
   name, description, and any name clash with an existing skill.
5. **Save** creates the checked skills as published version 1. **Cancel** discards everything.
   Nothing is saved before Save.
6. A name clash with an existing skill blocks saving that skill until the user renames it
   in the dialog. Other skills in the batch are not blocked.
7. Invalid input (not a `.md` or `.zip`, empty file, zip with no `.md` entries, or a file
   over the size limit in Decisions item 3) is rejected in the dialog with a message. No draft
   is created.

### Agent linking (agent editor → Skills tab)
1. The tab lists all workspace skills. Header shows `N of M enabled`, where N is the number
   of skills linked to this agent.
2. Each row has a checkbox (linked or not), the skill name and type badge, and a drag handle.
3. Checking or unchecking links or unlinks immediately. Dragging reorders immediately.
   No Save button on this tab. A failed change is reverted in the UI and shows an error.
4. The hint reads: *Order matters — earlier skills appear earlier in the assembled prompt.*
5. The Agents list card shows the count of linked skills (`N skills`).

### Enable toggle and deletion
1. The skill-level **enable** toggle turns a skill off for every agent. A globally disabled
   skill stays visible on agents, greyed, with a *disabled globally* note.
2. The agent checkbox controls only that agent's link.
3. **Delete** is available from each card's trash button and from the skill detail header.
   Both open the same confirm dialog, which states how many agents link the skill and that its
   versions will be removed. On confirm, links and versions are
   removed by cascade. Past run traces keep their own copy of the prompt block and are not
   changed.

### Review run (what the server must provide)
1. At review start, the server loads the agent's linked skills in `order` ascending.
2. Only skills that are **enabled globally** and **linked to the agent** are included.
   Others are skipped, not errors.
3. The body of each included skill's **latest published version** is passed to
   `reviewer-core` as a resolved string in the `skills` input. `reviewer-core` renders them
   as the `## Skills / rules` block. Resolution happens in the server; `reviewer-core`
   does no I/O.
4. The run trace `prompt_assembly.skills` holds the rendered skills block, so the trace
   shows the block and its token cost. If no skill is active, the field is `null`.
5. A change made during a run does not affect that run.

## Acceptance criteria

- [ ] Given skills in the workspace, when `/skills` loads, then each card shows name,
      type, description, source, enable toggle and agent count.
- [ ] Given a card, when it renders, then it shows the type-tinted icon tile, the type and source
      badges, and a footer with agents, pull and accept figures; accept is green.
- [ ] Given a card's trash button, when clicked and confirmed, then the skill is removed from the
      library and the preview clears if it was selected.
- [ ] Given a card is clicked, when the preview opens, then it shows the latest published
      body as the agent receives it.
- [ ] Given a skill body is edited, when autosaved, then the draft changes, the published
      version does not, and a review run still uses the published body.
- [ ] Given a draft is published, when Publish is clicked, then a `skill_versions` row
      exists, `skills.version` is incremented, and the next review uses the new body.
- [ ] Given Publish is disabled, when the draft equals the latest published version, then
      Publish cannot be clicked.
- [ ] Given an old version is restored, when restored, then a new version with that text becomes
      current, the draft matches it, reviews use it, and earlier versions are unchanged.
- [ ] Given a `.md` file is imported, when the dialog shows, then nothing is saved until
      Save; Cancel leaves no skill behind.
- [ ] Given a `.zip` with three `.md` skills, when imported, then all three are listed with
      checkboxes, and Save creates exactly the checked ones as version 1.
- [ ] Given a zip where one entry fails to parse, when imported, then the error is listed and
      the valid entries are still offered.
- [ ] Given an imported name clashes with an existing skill, when Save is attempted, then that
      skill is blocked with a rename prompt and the others save.
- [ ] Given a tar or other unsupported file, when chosen, then it is rejected with a message
      and no draft is created.
- [ ] Given the agent's Skills tab, when a skill is checked, then it is linked immediately,
      and reloading the page shows it linked.
- [ ] Given linked skills, when one is dragged to a new position, then the order persists
      immediately and reloads in the same order.
- [ ] Given a link change fails on the server, when it happens, then the checkbox reverts and
      an error is shown.
- [ ] Given an agent with three linked skills and one globally disabled, when a review runs,
      then the prompt contains the two enabled skills in link order and not the disabled one.
- [ ] Given a review run completes, when its trace is opened, then `prompt_assembly.skills`
      shows the block; it is `null` when no skill is active.
- [ ] Given a skill is deleted, when confirmed, then its links and versions are removed, the
      warning shows the linked agent count beforehand, and past run traces still display.
- [ ] Given a skill body is used in a review, when rendered, then it is inserted as text only;
      no code, tool, or network call is made from it.

- [ ] Given a skill with linked agents, when Stats opens, then Used by shows the linked
      agent count and each agent links to its editor.
- [ ] Given runs that used the skill, when Stats opens, then Pull frequency equals runs with the
      skill divided by all runs of linked agents, and Findings (30d) counts only findings from
      those runs in the last 30 days.
- [ ] Given accepted and dismissed findings from skill runs, when Stats opens, then Accept rate
      equals accepted divided by decided findings, and shows `—` when none are decided.
- [ ] Given no runs have used the skill, when Stats opens, then every tile shows zero or `—`
      and the donut shows an empty state.
- [ ] Given the tabs, when the skill page opens, then the tabs read Config, Preview, Stats and
      Versions, in that order.

## Test plan (to be confirmed)
- Unit (client): skill card, preview, editor (draft vs published), publish button state,
  import dialog (checkboxes, clash, error rows), agent Skills tab (immediate link, revert on
  error, reorder). Mock `fetch` via `src/lib/hooks/*`.
- Unit (server, hermetic): zip parsing into drafts, file validation, skill-to-prompt resolution
  (order, enabled filter, latest published version).
- Integration (`*.it.test.ts`): publish increments version, restore publishes a new version, link and
  order persistence, cascade on delete.
- E2E (`../e2e`): create a skill, import a zip with two skills, link to two agents, edit and
  publish, run a review, check the trace block. The requirements' "Final experiment" is this
  journey, run once with no skills and once with skills, for a happy-path PR and for a PR with
  a route change.

## Out of scope
- Import from URL, community search (deferred until a catalog source and vetting exist).
- Tar and other archive formats.
- Evals and CI tabs, and the "Run on evals" button (shown in the design, not in this feature).
- Dollar cost per finding category (the mockup's `$` values): findings do not record cost.
- Executing skill content, or skills that call tools or code.

## Decisions on remaining questions

1. **Per-agent on/off:** the checkbox is link on/off only. No "linked but off" state.
   `agent_skills` gets no `enabled` column.
2. **Zip layout:** every `.md` file anywhere in the zip is one skill; folder structure is
   ignored. `README.md` is skipped, since it is usually documentation for the archive.
3. **Size limits:** 2 MB per zip, 100 KB per skill body. Larger inputs are rejected in the
   import dialog with a message.
4. **Publish note:** optional, shown in the Versions list.
5. **Skill types:** `rubric | convention | security | custom`, unchanged.
6. **Evidence files:** ignored in this feature. The `skills.evidence_files` column stays
   unused for now.
7. **UI copy:** reuse the strings in `client/messages/en/skills.json` where they fit, and
   add new keys for the features this spec adds (publish, restore, delete, zip import, link
   errors).
8. **Schema:** approved. `skills.body` is the working draft; `skill_versions` holds published
   bodies. Schema edits go in `server/src/db/schema/*.ts`, and the migration is generated with
   `pnpm db:generate` for you to review.
9. **Stats data source:** derived from existing tables. Skill usage comes from the run trace's
   prompt block, findings and decisions come from `findings`, and linked agents come from
   `agent_skills`. No new table or column.

## Current state (as found, for the builder)

- Server tables exist: `skills`, `skill_versions`, `agent_skills`
  (`server/src/db/schema/skills.ts`, `agents.ts`). Draft-vs-published needs a decision on
  where the draft body lives. Proposed: `skills.body` is the draft and `skill_versions` holds
  published bodies. Any schema change goes through `pnpm db:generate` by you.
- Agent link endpoints exist: `GET/POST /agents/:id/skills`
  (`server/src/modules/agents/`). They already support set-all and link-one, which covers
  check, uncheck and reorder.
- **No skills module or routes** (`/skills` CRUD, publish, restore, import, delete) yet.
- Shared contracts exist for `Skill`, `SkillType`, `SkillSource`, `CommunitySkill`,
  `AgentSkillLink` (`server/src/vendor/shared/contracts/knowledge.ts`). Copy to
  `client/src/vendor/shared` when changed.
- `reviewer-core` already accepts `skills?: string[]` and renders `## Skills / rules`
  (`reviewer-core/src/prompt.ts`).
- **Gap:** the review run passes `skills: null` into the trace
  (`server/src/modules/reviews/run-executor.ts`, ~line 425). Linked skills never reach the
  prompt today. Wiring this is the core of the feature.
- Client: `client/messages/en/skills.json` exists; no `/skills` route, skill components, or
  agent Skills tab yet (`AgentEditor.tsx` is Config-only).
