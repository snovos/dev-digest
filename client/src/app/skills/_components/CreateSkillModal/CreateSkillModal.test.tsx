import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import skillsMessages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { ApiError } from "@/lib/api";

const createAsync = vi.fn();
const push = vi.fn();

vi.mock("@/lib/hooks/skills", () => ({
  useCreateSkill: () => ({ mutateAsync: createAsync, isPending: false }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

import { CreateSkillModal } from "./CreateSkillModal";

function renderModal(onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
      <ToastProvider>
        <CreateSkillModal onClose={onClose} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  return onClose;
}

beforeEach(() => {
  createAsync.mockReset();
  push.mockReset();
});
afterEach(cleanup);

function fill(name: string, description: string, body: string) {
  fireEvent.change(screen.getByPlaceholderText("pr-quality-rubric"), { target: { value: name } });
  fireEvent.change(screen.getByPlaceholderText("What this skill tells the reviewer to check"), { target: { value: description } });
  fireEvent.change(document.querySelector("textarea")!, { target: { value: body } });
}

describe("CreateSkillModal", () => {
  it("rejects a name that is not kebab-case without creating anything", () => {
    renderModal();
    fill("Not Kebab", "desc", "# Body");
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(screen.getByText(/Use kebab-case/)).toBeInTheDocument();
    expect(createAsync).not.toHaveBeenCalled();
  });

  it("creates the skill and opens its page", async () => {
    createAsync.mockResolvedValue({ id: "s9", name: "pr-quality-rubric" });
    const onClose = renderModal();
    fill("pr-quality-rubric", "Rubric", "# PR Quality");
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills?skill=s9"));
    expect(createAsync).toHaveBeenCalledWith({
      name: "pr-quality-rubric",
      description: "Rubric",
      type: "custom",
      body: "# PR Quality",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the name clash inline when the server returns a conflict", async () => {
    createAsync.mockRejectedValue(new ApiError("dup", 409, "conflict"));
    renderModal();
    fill("taken-name", "Rubric", "# Body");
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(await screen.findByText("A skill with this name already exists.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
