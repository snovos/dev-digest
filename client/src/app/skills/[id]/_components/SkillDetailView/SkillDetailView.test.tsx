import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import skillsMessages from "../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/hooks/skills", () => ({
  useDeleteSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useSkillVersions: () => ({ data: [], isLoading: false }),
  useSkillStats: () => ({ data: undefined, isLoading: true, isError: false }),
  useUpdateSkill: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  usePublishSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRestoreSkillVersion: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { SkillDetailView } from "./SkillDetailView";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "pr-quality-rubric",
  description: "Rubric",
  type: "rubric",
  source: "manual",
  body: "# Rubric",
  enabled: true,
  version: 5,
  has_draft: false,
  agent_count: 3,
};

describe("SkillDetailView tabs", () => {
  it("shows Config, Preview, Stats and Versions in that order", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
        <ToastProvider>
          <SkillDetailView skill={SKILL} tab="config" onTab={vi.fn()} />
        </ToastProvider>
      </NextIntlClientProvider>,
    );
    const tabs = ["Config", "Preview", "Stats", "Versions"].map((label) => screen.getByText(label));
    for (let i = 1; i < tabs.length; i++) {
      // Each tab label comes after the previous one in document order.
      expect(tabs[i - 1]!.compareDocumentPosition(tabs[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByText("Configuration")).toBeInTheDocument();
  });
});
