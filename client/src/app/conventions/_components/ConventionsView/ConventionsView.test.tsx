import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate, ConventionList } from "@devdigest/shared";
import messages from "../../../../../messages/en/conventions.json";
import skillsMessages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

const scanAsync = vi.fn();
const deselectMutate = vi.fn();
let listData: ConventionList | undefined;

vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repoId: "r1", activeRepo: { id: "r1", name: "payments-api", full_name: "acme/payments-api" } }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/hooks/conventions", () => ({
  useConventions: () => ({ data: listData, isLoading: false, isError: false, refetch: vi.fn() }),
  useScanConventions: () => ({ mutateAsync: scanAsync, isPending: false }),
  useUpdateConvention: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useDeselectAllConventions: () => ({ mutate: deselectMutate, isPending: false }),
  useConventionSkillDraft: () => ({ data: undefined, isLoading: true, isError: false }),
  useSaveConventionSkill: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { ConventionsView } from "./ConventionsView";

function conv(name: string, status: ConventionCandidate["status"]): ConventionCandidate {
  return {
    id: name,
    name,
    rule: `Rule ${name}`,
    evidence_path: "src/a.ts",
    evidence_snippet: `snippet ${name}`,
    evidence_start_line: 1,
    evidence_end_line: 2,
    commit_sha: "abc",
    confidence: 0.85,
    status,
    created_at: new Date().toISOString(),
  };
}

function renderView() {
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages, skills: skillsMessages }} now={new Date()} timeZone="UTC">
      <ToastProvider>
        <ConventionsView />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  scanAsync.mockReset().mockResolvedValue({ saved: 2, dropped: 1 });
  deselectMutate.mockReset();
});
afterEach(cleanup);

describe("ConventionsView", () => {
  it("shows only the empty state before the first scan, with Run extraction", () => {
    listData = { conventions: [], sampled_files: null, last_scan_at: null, accepted: 0, total: 0 };
    renderView();
    expect(screen.getByText("No conventions extracted yet")).toBeInTheDocument();
    expect(screen.queryByText("Conventions in")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-scan" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run extraction" }));
    expect(scanAsync).toHaveBeenCalled();
  });

  it("shows the scan summary, counts and enables Create skill once something is accepted", () => {
    listData = {
      conventions: [conv("alpha", "accepted"), conv("bravo", "pending"), conv("charlie", "rejected")],
      sampled_files: 12,
      last_scan_at: new Date().toISOString(),
      accepted: 1,
      total: 3,
    };
    renderView();
    expect(screen.getByText(/Detected from 12 sample files/)).toBeInTheDocument();
    expect(screen.getByText("1 of 3 accepted")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create skill" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Deselect all" }));
    expect(deselectMutate).toHaveBeenCalled();
  });

  it("disables Create skill and Deselect all when nothing is accepted", () => {
    listData = {
      conventions: [conv("alpha", "pending")],
      sampled_files: 12,
      last_scan_at: new Date().toISOString(),
      accepted: 0,
      total: 1,
    };
    renderView();
    expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Deselect all" })).toBeDisabled();
  });

  it("asks in a dialog (not window.confirm) before a re-scan wipes decided conventions", async () => {
    listData = {
      conventions: [conv("alpha", "accepted")],
      sampled_files: 12,
      last_scan_at: new Date().toISOString(),
      accepted: 1,
      total: 1,
    };
    const confirm = vi.spyOn(window, "confirm");
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));
    expect(screen.getByText("Re-scan this repo?")).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(scanAsync).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Re-scan" }));
    await waitFor(() => expect(scanAsync).toHaveBeenCalled());
    confirm.mockRestore();
  });

  it("re-scans without asking when nothing has been decided", async () => {
    listData = {
      conventions: [conv("alpha", "pending")],
      sampled_files: 12,
      last_scan_at: new Date().toISOString(),
      accepted: 0,
      total: 1,
    };
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));
    expect(screen.queryByText("Re-scan this repo?")).not.toBeInTheDocument();
    await waitFor(() => expect(scanAsync).toHaveBeenCalled());
  });
});
