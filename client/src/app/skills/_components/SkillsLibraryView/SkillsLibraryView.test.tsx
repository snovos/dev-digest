import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill, SkillVersion } from "@devdigest/shared";
import skillsMessages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { matchesSkill, publishedBodyOf } from "./helpers";

const updateMutate = vi.fn();
const deleteAsync = vi.fn();
let usageData: { id: string; pull_frequency: number | null; accept_rate: number | null }[] = [];
let skillsData: Skill[] | undefined;
let versionsData: SkillVersion[] | undefined;

vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({ data: skillsData, isLoading: false, isError: false, refetch: vi.fn() }),
  useSkillVersions: () => ({ data: versionsData, isLoading: false }),
  useSkillUsage: () => ({ data: usageData }),
  useSkill: (id: string | null) => ({ data: id ? skillsData?.find((x) => x.id === id) : undefined, isLoading: false }),
  useSkillStats: () => ({ data: undefined, isLoading: true, isError: false }),
  usePublishSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRestoreSkillVersion: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteSkill: () => ({ mutateAsync: deleteAsync, isPending: false }),
  useUpdateSkill: () => ({ mutate: updateMutate, isPending: false }),
  useCreateSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useParseSkillImport: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCommitSkillImport: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => searchParams,
}));

import { SkillsLibraryView } from "./SkillsLibraryView";

function skill(id: string, name: string, extra: Partial<Skill> = {}): Skill {
  return {
    id,
    name,
    description: `${name} rule`,
    type: "rubric",
    source: "manual",
    body: "draft body",
    enabled: true,
    version: 2,
    has_draft: false,
    agent_count: 1,
    ...extra,
  };
}

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
      <ToastProvider>
        <SkillsLibraryView />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  searchParams = new URLSearchParams();
  updateMutate.mockReset();
  deleteAsync.mockReset().mockResolvedValue({ ok: true });
  usageData = [];
  versionsData = undefined;
});
afterEach(cleanup);

describe("SkillsLibraryView", () => {
  it("shows a card per skill with its type, source and agent count", () => {
    skillsData = [skill("s1", "pr-quality-rubric"), skill("s2", "no-then-chains", { source: "imported_file", type: "convention" })];
    renderView();
    const card = screen.getByText("pr-quality-rubric").closest("[role='button']") as HTMLElement;
    expect(within(card).getByText("rubric")).toBeInTheDocument();
    expect(within(card).getByText("Manual")).toBeInTheDocument();
    expect(within(card).getByText("1 agent")).toBeInTheDocument();
    expect(screen.getByText("Imported")).toBeInTheDocument();
  });

  it("filters cards by name or description", () => {
    skillsData = [skill("s1", "pr-quality-rubric"), skill("s2", "secret-leakage-gate")];
    renderView();
    fireEvent.change(screen.getByPlaceholderText("Search skills…"), { target: { value: "secret" } });
    expect(screen.queryByText("pr-quality-rubric")).not.toBeInTheDocument();
    expect(screen.getByText("secret-leakage-gate")).toBeInTheDocument();
  });

  it("opens the selected skill with Config, Preview, Stats and Versions tabs", () => {
    skillsData = [skill("s1", "pr-quality-rubric")];
    renderView();
    expect(screen.getByText("Select a skill")).toBeInTheDocument();
    fireEvent.click(screen.getByText("pr-quality-rubric").closest("[role='button']")!);
    const labels = ["Config", "Preview", "Stats", "Versions"].map((l) => screen.getByText(l));
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i - 1]!.compareDocumentPosition(labels[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByText("Configuration")).toBeInTheDocument();
  });

  it("opens the skill named in ?skill= in the split view (e.g. right after creating it)", () => {
    skillsData = [skill("s1", "pr-quality-rubric"), skill("s2", "new-skill")];
    searchParams = new URLSearchParams("skill=s2");
    renderView();
    expect(screen.queryByText("Select a skill")).not.toBeInTheDocument();
    expect(screen.getByText("new-skill", { selector: "h1" })).toBeInTheDocument();
  });

  it("previews the published version, not the draft", () => {
    skillsData = [skill("s1", "pr-quality-rubric", { has_draft: true, body: "unpublished draft" })];
    versionsData = [
      { skill_id: "s1", version: 1, body: "old text", description: null, note: null, created_at: "2026-01-01T00:00:00Z" },
      { skill_id: "s1", version: 2, body: "published text", description: null, note: "v2", created_at: "2026-02-01T00:00:00Z" },
    ];
    renderView();
    fireEvent.click(screen.getByText("pr-quality-rubric").closest("[role='button']")!);
    fireEvent.click(screen.getByText("Preview"));
    expect(screen.getByText("published text")).toBeInTheDocument();
    expect(screen.queryByText("unpublished draft")).not.toBeInTheDocument();
  });

  it("toggling a card saves enabled on the skill without selecting it", () => {
    skillsData = [skill("s1", "pr-quality-rubric")];
    renderView();
    fireEvent.click(screen.getByRole("switch"));
    expect(updateMutate).toHaveBeenCalledWith({ id: "s1", patch: { enabled: false } }, expect.any(Object));
  });

  it("offers import and create from the Add Skill menu", () => {
    skillsData = [];
    renderView();
    expect(screen.getByText("No skills yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add Skill/ }));
    expect(screen.getByText("Import from file")).toBeInTheDocument();
    // The empty state also offers "Create from scratch", so the menu item is one of several.
    expect(screen.getAllByText("Create from scratch").length).toBeGreaterThan(1);
  });
});

describe("SkillsLibraryView card details", () => {
  it("shows pull and accept figures in the card footer, accept in green", () => {
    skillsData = [skill("s1", "pr-quality-rubric")];
    usageData = [{ id: "s1", pull_frequency: 0.71, accept_rate: 0.74 }];
    renderView();
    expect(screen.getByText("71% pull")).toBeInTheDocument();
    expect(screen.getByText("74% accept")).toHaveStyle({ color: "var(--ok)" });
  });

  it("deletes a skill from its card after confirmation", async () => {
    skillsData = [skill("s1", "pr-quality-rubric")];
    renderView();
    const card = screen.getByText("pr-quality-rubric").closest("[role='button']") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: "Delete skill" }));
    expect(screen.getByText('Delete "pr-quality-rubric"?')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete skill" }));
    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith("s1"));
  });
});

describe("skills helpers", () => {
  it("matches name and description case-insensitively and treats empty as all", () => {
    expect(matchesSkill({ name: "Alpha", description: "x" }, "alp")).toBe(true);
    expect(matchesSkill({ name: "a", description: "Detects SECRETS" }, "secrets")).toBe(true);
    expect(matchesSkill({ name: "a", description: "b" }, "")).toBe(true);
    expect(matchesSkill({ name: "a", description: "b" }, "zzz")).toBe(false);
  });

  it("picks the body of the latest published version", () => {
    const versions = [
      { skill_id: "s", version: 1, body: "one", description: null, note: null, created_at: "" },
      { skill_id: "s", version: 2, body: "two", description: null, note: null, created_at: "" },
    ];
    expect(publishedBodyOf({ version: 2 }, versions)).toBe("two");
    expect(publishedBodyOf({ version: 3 }, versions)).toBeUndefined();
    expect(publishedBodyOf({ version: 1 }, undefined)).toBeUndefined();
  });
});
