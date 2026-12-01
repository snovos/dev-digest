import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../messages/en/conventions.json";
import { ConventionCard } from "./ConventionCard";
import { confidenceColor, evidenceLabel } from "./helpers";

afterEach(cleanup);

const C: ConventionCandidate = {
  id: "c1",
  name: "async-await",
  rule: "Always use async/await instead of .then() chains",
  evidence_path: "src/api/users.ts",
  evidence_snippet: "const user = await db.users.find(id);",
  evidence_start_line: 23,
  evidence_end_line: 31,
  commit_sha: "abc123",
  confidence: 0.91,
  status: "pending",
  created_at: "2026-11-30T00:00:00Z",
};

function renderCard(c: ConventionCandidate = C, handlers: Partial<{ onStatus: (s: string) => void; onRule: (r: string) => Promise<boolean> }> = {}) {
  const onStatus = handlers.onStatus ?? vi.fn();
  const onRule = handlers.onRule ?? vi.fn(async () => true);
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages }}>
      <ConventionCard convention={c} repoFullName="acme/payments-api" onStatus={onStatus} onRule={onRule} />
    </NextIntlClientProvider>,
  );
  return { onStatus, onRule };
}

describe("ConventionCard", () => {
  it("shows the rule, the snippet, and a GitHub link at the scan commit and lines", () => {
    renderCard();
    expect(screen.getByText(C.rule)).toBeInTheDocument();
    expect(screen.getByText(C.evidence_snippet)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "src/api/users.ts:23-31" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/payments-api/blob/abc123/src/api/users.ts#L23-L31");
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByText("91%")).toBeInTheDocument();
  });

  it("accepts a pending convention, and pressing Accepted again moves it back to pending", () => {
    const { onStatus } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onStatus).toHaveBeenCalledWith("accepted");
    cleanup();
    const second = renderCard({ ...C, status: "accepted" });
    fireEvent.click(screen.getByRole("button", { name: "Accepted" }));
    expect(second.onStatus).toHaveBeenCalledWith("pending");
  });

  it("rejects, and an accepted card can be rejected directly", () => {
    const { onStatus } = renderCard({ ...C, status: "accepted" });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onStatus).toHaveBeenCalledWith("rejected");
  });

  it("edits the rule text and hides Edit on rejected cards", async () => {
    const { onRule } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    fireEvent.change(screen.getByDisplayValue(C.rule), { target: { value: "Use async/await" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onRule).toHaveBeenCalledWith("Use async/await"));
    cleanup();
    renderCard({ ...C, status: "rejected" });
    expect(screen.queryByRole("button", { name: "Edit rule" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rejected" })).toBeInTheDocument();
  });
});

describe("convention card helpers", () => {
  it("colours confidence green, amber and red", () => {
    expect(confidenceColor(0.91)).toBe("var(--ok)");
    expect(confidenceColor(0.78)).toBe("var(--warn)");
    expect(confidenceColor(0.4)).toBe("var(--crit)");
  });

  it("labels a single line without a range", () => {
    expect(evidenceLabel("a.ts", 4, 4)).toBe("a.ts:4");
    expect(evidenceLabel("a.ts", 1, 9)).toBe("a.ts:1-9");
  });
});
