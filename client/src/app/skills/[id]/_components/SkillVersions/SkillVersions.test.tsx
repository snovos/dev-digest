import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill, SkillVersion } from "@devdigest/shared";
import skillsMessages from "../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

const restoreAsync = vi.fn();
let versionsData: SkillVersion[] | undefined;

vi.mock("@/lib/hooks/skills", () => ({
  useSkillVersions: () => ({ data: versionsData, isLoading: false }),
  useRestoreSkillVersion: () => ({ mutateAsync: restoreAsync, isPending: false }),
}));

import { SkillVersions } from "./SkillVersions";

const SKILL: Skill = {
  id: "s1",
  name: "pr-quality-rubric",
  description: "Rubric",
  type: "rubric",
  source: "manual",
  body: "line one\nline two changed",
  enabled: true,
  version: 2,
  has_draft: false,
  agent_count: 0,
};

const VERSIONS: SkillVersion[] = [
  { skill_id: "s1", version: 2, body: "line one\nline two changed", description: null, note: "Tightened", created_at: "2026-02-01T00:00:00Z" },
  { skill_id: "s1", version: 1, body: "line one\nline two", description: null, note: null, created_at: "2026-01-01T00:00:00Z" },
];

function renderVersions(skill: Skill = SKILL) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
      <ToastProvider>
        <SkillVersions skill={skill} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  restoreAsync.mockReset().mockResolvedValue({ ...SKILL, version: 3 });
  versionsData = VERSIONS;
});
afterEach(cleanup);

describe("SkillVersions", () => {
  it("marks the current version: diff is available, restore is not", () => {
    renderVersions();
    const v2 = screen.getByTestId("version-2");
    expect(within(v2).getByText("Current")).toBeInTheDocument();
    expect(within(v2).queryByRole("button", { name: "Restore" })).not.toBeInTheDocument();

    const v1 = screen.getByTestId("version-1");
    expect(within(v1).getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("shows the line changes of an older version against the one before it", () => {
    versionsData = [
      { skill_id: "s1", version: 3, body: "line one\nline two changed", description: null, note: "Current", created_at: "2026-03-01T00:00:00Z" },
      { skill_id: "s1", version: 2, body: "line one\nline two changed", description: null, note: "Tightened", created_at: "2026-02-01T00:00:00Z" },
      { skill_id: "s1", version: 1, body: "line one\nline two", description: null, note: null, created_at: "2026-01-01T00:00:00Z" },
    ];
    renderVersions({ ...SKILL, version: 3 });
    const v2 = screen.getByTestId("version-2");
    fireEvent.click(within(v2).getByRole("button", { name: "Diff" }));

    const diff = screen.getByTestId("version-diff");
    expect(diff).toHaveTextContent("- line two");
    expect(diff).toHaveTextContent("+ line two changed");
    expect(diff).toHaveTextContent("line one");
  });

  it("shows a description change in the diff", () => {
    versionsData = [
      { skill_id: "s1", version: 3, body: "same", description: "New text", note: "Current", created_at: "2026-03-01T00:00:00Z" },
      { skill_id: "s1", version: 2, body: "same", description: "New text", note: "Tightened", created_at: "2026-02-01T00:00:00Z" },
      { skill_id: "s1", version: 1, body: "same", description: "Old text", note: null, created_at: "2026-01-01T00:00:00Z" },
    ];
    renderVersions({ ...SKILL, version: 3 });
    fireEvent.click(within(screen.getByTestId("version-2")).getByRole("button", { name: "Diff" }));
    expect(screen.getByTestId("description-diff")).toHaveTextContent("Old text → New text");
  });

  it("explains that the first version has nothing to compare against", () => {
    renderVersions();
    const v1 = screen.getByTestId("version-1");
    fireEvent.click(within(v1).getByRole("button", { name: "Diff" }));
    expect(screen.getByText("First version. There is nothing before it to compare.")).toBeInTheDocument();
  });

  it("toggles the diff button between Diff and Hide", () => {
    versionsData = [
      { skill_id: "s1", version: 3, body: "line one\nline two changed", description: null, note: "Current", created_at: "2026-03-01T00:00:00Z" },
      { skill_id: "s1", version: 2, body: "line one\nline two changed", description: null, note: "Tightened", created_at: "2026-02-01T00:00:00Z" },
      { skill_id: "s1", version: 1, body: "line one\nline two", description: null, note: null, created_at: "2026-01-01T00:00:00Z" },
    ];
    renderVersions({ ...SKILL, version: 3 });
    const v2 = screen.getByTestId("version-2");
    fireEvent.click(within(v2).getByRole("button", { name: "Diff" }));
    expect(screen.getByTestId("version-diff")).toBeInTheDocument();
    fireEvent.click(within(v2).getByRole("button", { name: "Hide" }));
    expect(screen.queryByTestId("version-diff")).not.toBeInTheDocument();
    expect(within(v2).getByRole("button", { name: "Diff" })).toBeInTheDocument();
  });

  it("restores an older version, which publishes it as the current version", async () => {
    renderVersions();
    const v1 = screen.getByTestId("version-1");
    fireEvent.click(within(v1).getByRole("button", { name: "Restore" }));
    expect(restoreAsync).toHaveBeenCalledWith({ id: "s1", version: 1 });
  });
});
