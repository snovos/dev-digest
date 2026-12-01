import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import skillsMessages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

const parseAsync = vi.fn();
const commitAsync = vi.fn();

vi.mock("@/lib/read-file-base64", () => ({ readFileBase64: vi.fn(async () => "QkFTRTY0") }));
vi.mock("@/lib/hooks/skills", () => ({
  useParseSkillImport: () => ({ mutateAsync: parseAsync, isPending: false }),
  useCommitSkillImport: () => ({ mutateAsync: commitAsync, isPending: false }),
}));

import { ImportSkillsDialog } from "./ImportSkillsDialog";

function renderDialog(onClose = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: skillsMessages }}>
      <ToastProvider>
        <ImportSkillsDialog onClose={onClose} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  return onClose;
}

function pickFile(name: string) {
  const input = document.querySelector("input[type=file]") as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["x"], name, { type: "text/markdown" })] } });
}

const DRAFTS = [
  { name: "alpha", description: "Alpha rule", type: "custom", body: "# alpha", source_file: "a.md", name_taken: false },
  { name: "beta", description: "Beta rule", type: "custom", body: "# beta", source_file: "b.md", name_taken: true },
];

beforeEach(() => {
  parseAsync.mockReset();
  commitAsync.mockReset();
});
afterEach(cleanup);

describe("ImportSkillsDialog", () => {
  it("parses the file and lists drafts without saving anything", async () => {
    parseAsync.mockResolvedValue({ drafts: DRAFTS, errors: [{ file: "bad.md", message: "File is empty." }] });
    renderDialog();
    pickFile("skills.zip");

    expect(await screen.findByText("Skills to import")).toBeInTheDocument();
    expect(parseAsync).toHaveBeenCalledWith({ filename: "skills.zip", content_base64: "QkFTRTY0" });
    expect(screen.getByText(/File is empty\./)).toBeInTheDocument();
    expect(screen.getByText("A skill with this name exists. Rename it to import.")).toBeInTheDocument();
    expect(commitAsync).not.toHaveBeenCalled();
  });

  it("starts with name-clashing drafts unchecked, and saves only the checked ones", async () => {
    parseAsync.mockResolvedValue({ drafts: DRAFTS, errors: [] });
    commitAsync.mockResolvedValue({ created: [{ id: "s1", name: "alpha" }], rejected: [] });
    const onClose = renderDialog();
    pickFile("skills.zip");

    await screen.findByText("Skills to import");
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes[0]).toHaveAttribute("aria-checked", "true");
    expect(boxes[1]).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("button", { name: "Import 1 skill" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(commitAsync).toHaveBeenCalledWith([{ name: "alpha", description: "Alpha rule", type: "custom", body: "# alpha" }]);
  });

  it("keeps the dialog open and reports clashes the server rejects", async () => {
    parseAsync.mockResolvedValue({
      drafts: [{ ...DRAFTS[0]!, name_taken: false }],
      errors: [],
    });
    commitAsync.mockResolvedValue({ created: [], rejected: [{ name: "alpha", reason: "A skill with this name already exists." }] });
    const onClose = renderDialog();
    pickFile("one.md");

    await screen.findByText("Skills to import");
    fireEvent.click(screen.getByRole("button", { name: "Import 1 skill" }));
    expect(await screen.findByText(/Not imported: alpha/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    const row = screen.getByRole("checkbox").closest("div")!.parentElement as HTMLElement;
    expect(within(row).getByText("A skill with this name exists. Rename it to import.")).toBeInTheDocument();
  });

  it("rejects an unsupported file type before reading or parsing it", async () => {
    renderDialog();
    pickFile("tool.tar");
    expect(await screen.findByText("Only .md and .zip files can be imported.")).toBeInTheDocument();
    expect(parseAsync).not.toHaveBeenCalled();
  });
});
