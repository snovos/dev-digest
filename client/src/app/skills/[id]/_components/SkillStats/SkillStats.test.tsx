import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SkillStats as Stats } from "@devdigest/shared";
import skillsMessages from "../../../../../../messages/en/skills.json";
import { StatsBody } from "./SkillStats";
import { formatPercent, categoryColor } from "./helpers";

afterEach(cleanup);

function renderStats(stats: Stats, onOpenAgent = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
      <StatsBody stats={stats} onOpenAgent={onOpenAgent} />
    </NextIntlClientProvider>,
  );
  return onOpenAgent;
}

const USED: Stats = {
  used_by_agents: [
    { id: "a1", name: "Security Reviewer" },
    { id: "a2", name: "Test Quality Reviewer" },
  ],
  runs_with_skill: 5,
  pull_frequency: 0.71,
  accept_rate: 0.74,
  findings_30d: 12,
  findings_by_category: [
    { category: "security", count: 7 },
    { category: "bug", count: 3 },
  ],
};

describe("Skill Stats tab", () => {
  it("shows the four tiles with their figures", () => {
    renderStats(USED);
    expect(screen.getByText("Used by")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("71%")).toBeInTheDocument();
    expect(screen.getByText("74%")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });

  it("lists each linked agent and opens its editor from Open", () => {
    const onOpenAgent = renderStats(USED);
    const row = screen.getByText("Test Quality Reviewer").parentElement as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "Open" }));
    expect(onOpenAgent).toHaveBeenCalledWith("a2");
  });

  it("shows dashes and empty states when nothing has run yet", () => {
    renderStats({
      used_by_agents: [],
      runs_with_skill: 0,
      pull_frequency: null,
      accept_rate: null,
      findings_30d: 0,
      findings_by_category: [],
    });
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.getByText("No agents use this skill")).toBeInTheDocument();
    expect(screen.getByText("No findings yet")).toBeInTheDocument();
  });
});

describe("skill stats helpers", () => {
  it("formats a ratio as a whole percent", () => {
    expect(formatPercent(0.714)).toBe("71%");
    expect(formatPercent(1)).toBe("100%");
  });

  it("cycles category colours by rank", () => {
    expect(categoryColor(0)).not.toBe(categoryColor(1));
    expect(categoryColor(5)).toBe(categoryColor(0));
  });
});
