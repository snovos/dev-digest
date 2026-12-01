import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, Skill } from "@devdigest/shared";
import agentsMessages from "../../../../../../../../messages/en/agents.json";
import { ToastProvider } from "../../../../../../../lib/toast";

const setMutate = vi.fn();
const unlinkMutate = vi.fn();
let skillsData: Skill[] | undefined;
let linksData: { agent_id: string; skill_id: string; order: number }[] | undefined;

vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({ data: skillsData, isLoading: false }),
  useAgentSkillLinks: () => ({ data: linksData, isLoading: false }),
  useSetAgentSkills: () => ({ mutate: setMutate, isPending: false }),
  useUnlinkAgentSkill: () => ({ mutate: unlinkMutate, isPending: false }),
}));

import { SkillsTab } from "./SkillsTab";

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "x",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function skill(id: string, name: string, extra: Partial<Skill> = {}): Skill {
  return {
    id,
    name,
    description: `${name} description`,
    type: "security",
    source: "manual",
    body: "",
    enabled: true,
    version: 1,
    has_draft: false,
    agent_count: 0,
    ...extra,
  };
}

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: agentsMessages }}>
      <ToastProvider>
        <SkillsTab agent={AGENT} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  setMutate.mockReset();
  unlinkMutate.mockReset();
});
afterEach(cleanup);

describe("agent Skills tab", () => {
  it("lists linked skills first, in link order, with their checkboxes on", () => {
    skillsData = [skill("s1", "alpha"), skill("s2", "bravo"), skill("s3", "charlie")];
    linksData = [
      { agent_id: "ag1", skill_id: "s3", order: 0 },
      { agent_id: "ag1", skill_id: "s1", order: 1 },
    ];
    renderTab();

    const rows = screen.getAllByTestId(/^skill-row-/).map((r) => r.getAttribute("data-testid"));
    expect(rows).toEqual(["skill-row-charlie", "skill-row-alpha", "skill-row-bravo"]);
    expect(within(screen.getByTestId("skill-row-charlie")).getByRole("checkbox")).toHaveAttribute("aria-checked", "true");
    expect(within(screen.getByTestId("skill-row-bravo")).getByRole("checkbox")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("2 of 3 linked")).toBeInTheDocument();
  });

  it("checking a skill links it immediately, appended after the linked ones", () => {
    skillsData = [skill("s1", "alpha"), skill("s2", "bravo")];
    linksData = [{ agent_id: "ag1", skill_id: "s1", order: 0 }];
    renderTab();

    fireEvent.click(within(screen.getByTestId("skill-row-bravo")).getByRole("checkbox"));
    expect(setMutate).toHaveBeenCalledWith({ agentId: "ag1", skillIds: ["s1", "s2"] }, expect.any(Object));
  });

  it("unchecking a skill unlinks it immediately", () => {
    skillsData = [skill("s1", "alpha")];
    linksData = [{ agent_id: "ag1", skill_id: "s1", order: 0 }];
    renderTab();

    fireEvent.click(within(screen.getByTestId("skill-row-alpha")).getByRole("checkbox"));
    expect(unlinkMutate).toHaveBeenCalledWith({ agentId: "ag1", skillId: "s1" }, expect.any(Object));
  });

  it("marks skills that are disabled globally", () => {
    skillsData = [skill("s1", "alpha", { enabled: false })];
    linksData = [{ agent_id: "ag1", skill_id: "s1", order: 0 }];
    renderTab();
    expect(screen.getByText("disabled globally")).toBeInTheDocument();
  });

  it("shows an empty state when the library has no skills", () => {
    skillsData = [];
    linksData = [];
    renderTab();
    expect(screen.getByText("No skills in the library")).toBeInTheDocument();
  });
});
