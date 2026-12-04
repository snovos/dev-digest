import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import skillsMessages from "../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

const updateAsync = vi.fn();
const publishAsync = vi.fn();

vi.mock("@/lib/hooks/skills", () => ({
  useUpdateSkill: () => ({ mutate: vi.fn(), mutateAsync: updateAsync, isPending: false }),
  usePublishSkill: () => ({ mutateAsync: publishAsync, isPending: false }),
}));

import { SkillEditor, AUTOSAVE_MS } from "./SkillEditor";

const SKILL: Skill = {
  id: "s1",
  name: "pr-quality-rubric",
  description: "Rubric",
  type: "rubric",
  source: "manual",
  body: "# Published",
  enabled: true,
  version: 1,
  has_draft: false,
  agent_count: 0,
};

function renderEditor(skill: Skill = SKILL) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
      <ToastProvider>
        <SkillEditor skill={skill} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  updateAsync.mockReset().mockResolvedValue(SKILL);
  publishAsync.mockReset().mockResolvedValue({ skill_id: "s1", version: 2, body: "", description: null, note: null, created_at: "" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SkillEditor", () => {
  it("cannot publish when the draft matches the published version", () => {
    renderEditor();
    expect(screen.getByRole("button", { name: "Publish version" })).toBeDisabled();
  });

  it("autosaves an edit as a draft after a pause, with only the changed field", async () => {
    vi.useFakeTimers();
    renderEditor();
    fireEvent.change(document.querySelector("textarea")!, { target: { value: "# Draft" } });
    expect(screen.getByText("unsaved draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish version" })).not.toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(AUTOSAVE_MS + 10);
    });
    expect(updateAsync).toHaveBeenCalledWith({ id: "s1", patch: { body: "# Draft" } });
  });

  it("publishes the current draft with the change note, flushing pending edits first", async () => {
    vi.useFakeTimers();
    renderEditor();
    fireEvent.change(document.querySelector("textarea")!, { target: { value: "# Draft" } });
    fireEvent.change(screen.getByPlaceholderText("What changed in this version?"), { target: { value: "Tighter wording" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Publish version" }));
    });
    expect(updateAsync).toHaveBeenCalledWith({ id: "s1", patch: { body: "# Draft" } });
    expect(publishAsync).toHaveBeenCalledWith({ id: "s1", note: "Tighter wording" });
  });
});
