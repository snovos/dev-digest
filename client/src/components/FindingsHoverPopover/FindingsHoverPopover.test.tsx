import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReviewRecord } from "@devdigest/shared";
import messages from "../../../messages/en/prReview.json";

const usePrReviewsMock = vi.fn();
vi.mock("@/lib/hooks/reviews", () => ({
  usePrReviews: (prId: string | null) => usePrReviewsMock(prId),
}));

import { FindingsHoverPopover } from "./FindingsHoverPopover";

afterEach(() => {
  cleanup();
  usePrReviewsMock.mockReset();
});

const REVIEWS = [
  {
    id: "rev-1",
    run_id: "run-1",
    findings: [
      { id: "a", severity: "WARNING", category: "bug", title: "N+1 query", file: "users.ts", start_line: 46, end_line: 52, rationale: "", confidence: 0.9 },
      { id: "b", severity: "CRITICAL", category: "security", title: "Hardcoded key", file: "config.ts", start_line: 12, end_line: 12, rationale: "", confidence: 0.95 },
    ],
  },
] as unknown as ReviewRecord[];

function renderPopover(onRowClick = () => {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <div onClick={onRowClick}>
        <FindingsHoverPopover prId="pr-1" counts={{ critical: 1, warning: 1, suggestion: 0 }} emptyLabel="None" />
      </div>
    </NextIntlClientProvider>,
  );
}

describe("FindingsHoverPopover", () => {
  it("does not fetch or show the list until hovered", () => {
    usePrReviewsMock.mockReturnValue({ data: REVIEWS, isLoading: false });
    renderPopover();
    expect(usePrReviewsMock).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists the PR's findings grouped by severity on hover", () => {
    usePrReviewsMock.mockReturnValue({ data: REVIEWS, isLoading: false });
    renderPopover();
    fireEvent.mouseEnter(screen.getByRole("group"));
    expect(usePrReviewsMock).toHaveBeenLastCalledWith("pr-1");
    const titles = screen.getAllByText(/Hardcoded key|N\+1 query/).map((el) => el.textContent);
    expect(titles).toEqual(["Hardcoded key", "N+1 query"]);
    expect(screen.getByText("config.ts:12")).toBeInTheDocument();
    expect(screen.getByText("users.ts:46-52")).toBeInTheDocument();
  });

  it("hides the popover again on mouse leave", async () => {
    usePrReviewsMock.mockReturnValue({ data: REVIEWS, isLoading: false });
    renderPopover();
    const group = screen.getByRole("group");
    fireEvent.mouseEnter(group);
    fireEvent.mouseLeave(group);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("stays open when the pointer moves from the counter into the popover", async () => {
    usePrReviewsMock.mockReturnValue({ data: REVIEWS, isLoading: false });
    renderPopover();
    const group = screen.getByRole("group");
    fireEvent.mouseEnter(group);
    fireEvent.mouseLeave(group);
    fireEvent.mouseEnter(screen.getByRole("dialog"));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("clicks inside the popover do not reach the row", () => {
    usePrReviewsMock.mockReturnValue({ data: REVIEWS, isLoading: false });
    const onRowClick = vi.fn();
    renderPopover(onRowClick);
    fireEvent.mouseEnter(screen.getByRole("group"));
    fireEvent.click(screen.getByRole("dialog"));
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("shows the empty label and does not open when there are no findings", () => {
    usePrReviewsMock.mockReturnValue({ data: [], isLoading: false });
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <FindingsHoverPopover prId="pr-1" counts={{ critical: 0, warning: 0, suggestion: 0 }} emptyLabel="-" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("-")).toBeInTheDocument();
    fireEvent.mouseEnter(screen.getByText("-"));
    expect(usePrReviewsMock).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
