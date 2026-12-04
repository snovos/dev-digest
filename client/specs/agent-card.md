# Agent card

**Route:** `/agents` (list) and the agent list beside `/agents/:id`
**Status:** shipped with the Skills Lab work

## Goal
Show at a glance what each agent is configured to use and how it has performed.

## Behavior
1. Header: icon tile, agent name, enable toggle, and a delete button. Delete opens a confirm
   dialog (same pattern as deleting a skill), never a browser `confirm`. Deleting the agent open
   in the editor returns to the agents list.
2. Description, one line.
3. Meta row: the model chip and a `N skills` badge with the linked-skill count.
   - Each model has its own colour. Known models keep a fixed colour; any other model gets a
     stable palette colour derived from its name, so it is never grey.
4. Footer, after a rule: `N runs`, `NN% accept` in green, and `$X.XX avg`.
   - Runs: all runs of the agent.
   - Accept: accepted ÷ (accepted + dismissed) findings from the agent's reviews. `—` if none decided.
   - Avg: mean derived run cost over runs with a known price. `—` if none priced.
5. Disabled agents are dimmed.

## Acceptance criteria
- [ ] Given two agents on different models, when the list renders, then each model chip has its own colour.
- [ ] Given an agent with three linked skills, when the card renders, then the badge reads `3 skills`.
- [ ] Given an agent with runs and decided findings, when the card renders, then the footer shows
      the run count, the accept rate in green, and the average cost.
- [ ] Given an agent with no decided findings or priced runs, when the card renders, then the
      accept and cost figures show `—`.

## Out of scope
- Cost totals and a per-agent performance page (the Agent Performance screen).
