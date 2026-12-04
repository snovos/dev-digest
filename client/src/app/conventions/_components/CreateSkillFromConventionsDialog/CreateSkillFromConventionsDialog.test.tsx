import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionSkillDraft } from "@devdigest/shared";
import messages from "../../../../../messages/en/conventions.json";
import skillsMessages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

const saveAsync = vi.fn();
let draft: ConventionSkillDraft;

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/hooks/conventions", () => ({
  useConventionSkillDraft: () => ({ data: draft, isLoading: false, isError: false }),
  useSaveConventionSkill: () => ({ mutateAsync: saveAsync, isPending: false }),
}));

import { CreateSkillFromConventionsDialog } from "./CreateSkillFromConventionsDialog";

function renderDialog(onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages, skills: skillsMessages }}>
      <ToastProvider>
        <CreateSkillFromConventionsDialog repoId="r1" repoName="payments-api" onClose={onClose} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  return onClose;
}

beforeEach(() => {
  draft = {
    name: "payments-api-conventions",
    description: "3 house conventions extracted from payments-api",
    type: "convention",
    enabled: true,
    body: "# payments-api-conventions\n\n## alpha\nRule alpha",
    accepted_count: 3,
    existing_skill_id: null,
    next_version: 1,
  };
  saveAsync.mockReset().mockResolvedValue({ id: "s7", name: "payments-api-conventions", version: 1 });
  push.mockReset();
});
afterEach(cleanup);

describe("CreateSkillFromConventionsDialog", () => {
  it("is prefilled from the accepted conventions", () => {
    renderDialog();
    expect(screen.getByText(/Merged from 3 accepted conventions in payments-api/)).toBeInTheDocument();
    expect(screen.getByDisplayValue("payments-api-conventions")).toBeInTheDocument();
    expect(screen.getByDisplayValue("3 house conventions extracted from payments-api")).toBeInTheDocument();
    expect(document.querySelector("textarea")!.value).toContain("## alpha");
    expect(screen.getByText(/Saved as v1/)).toBeInTheDocument();
  });

  it("saves the edited values", async () => {
    const onClose = renderDialog();
    fireEvent.change(screen.getByDisplayValue("3 house conventions extracted from payments-api"), {
      target: { value: "House rules" },
    });
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith("/skills?skill=s7");
    expect(saveAsync).toHaveBeenCalledWith({
      name: "payments-api-conventions",
      description: "House rules",
      type: "convention",
      enabled: false,
      body: draft.body,
    });
  });

  it("says Update skill when the skill already exists", () => {
    draft = { ...draft, existing_skill_id: "s1", next_version: 3 };
    renderDialog();
    expect(screen.getByRole("button", { name: "Update skill" })).toBeInTheDocument();
    expect(screen.getByText("A skill with this name exists. Saving publishes v3 of it.")).toBeInTheDocument();
  });
});
