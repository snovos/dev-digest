import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrIntentResponse } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

type QueryState = { data?: PrIntentResponse; isLoading: boolean; isError: boolean };
type DetectState = { isPending: boolean; isError: boolean; error: Error | null };

let query: QueryState;
let detectState: DetectState;
const refetch = vi.fn();
const mutate = vi.fn();

vi.mock("@/lib/hooks/intent", () => ({
  usePrIntent: () => ({ ...query, refetch }),
  useDetectIntent: () => ({ ...detectState, mutate }),
}));

import { IntentCard } from "./IntentCard";

const loaded: PrIntentResponse = {
  stale: false,
  intent: {
    intent: "Add rate limiting to the public API",
    in_scope: ["rate limiter middleware", "429 responses"],
    out_of_scope: [],
    sources: ["title", "commits", "description", "diff_structure"],
    fallback: false,
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    head_sha: "a1b2c3d4",
    tokens_in: 900,
    tokens_out: 120,
    detected_at: new Date().toISOString(),
  },
};

function renderCard() {
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }} now={new Date()} timeZone="UTC">
      <IntentCard prId="pr-1" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  query = { data: loaded, isLoading: false, isError: false };
  detectState = { isPending: false, isError: false, error: null };
  refetch.mockReset();
  mutate.mockReset();
});
afterEach(cleanup);

describe("IntentCard", () => {
  it("shows the quoted summary, both lists and chips in the documented order, and re-detects", () => {
    renderCard();

    expect(screen.getByText("Intent")).toBeInTheDocument();
    expect(screen.getByText("“Add rate limiting to the public API”")).toBeInTheDocument();
    const inScope = screen.getByRole("list", { name: "In scope" });
    expect(within(inScope).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "rate limiter middleware",
      "429 responses",
    ]);
    expect(screen.getByText("Nothing listed")).toBeInTheDocument();

    const chips = ["Description", "Commits", "Title", "Diff structure"].map((c) => screen.getByText(c));
    for (let i = 1; i < chips.length; i++) {
      expect(chips[i - 1]!.compareDocumentPosition(chips[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByText(/deepseek\/deepseek-v4-flash/)).toBeInTheDocument();
    expect(screen.queryByText("Stale")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Re-detect/ }));
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it("shows the Stale badge and the fallback chip instead of Title and Diff structure", () => {
    query.data = {
      stale: true,
      intent: { ...loaded.intent!, sources: ["commits", "title", "diff_structure"], fallback: true },
    };
    renderCard();
    expect(screen.getByText("Stale")).toBeInTheDocument();
    expect(screen.getByText("The PR changed since this intent was detected")).toBeInTheDocument();
    expect(screen.getByText("Diff-only fallback")).toBeInTheDocument();
    expect(screen.queryByText("Title")).not.toBeInTheDocument();
    expect(screen.queryByText("Diff structure")).not.toBeInTheDocument();
  });

  it("covers loading, empty, load error and detecting states", () => {
    query = { isLoading: true, isError: false };
    renderCard();
    expect(screen.getByRole("status", { name: "Loading intent" })).toBeInTheDocument();
    cleanup();

    query = { data: { intent: null, stale: false }, isLoading: false, isError: false };
    renderCard();
    expect(screen.getByText("No intent detected yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Detect intent/ }));
    expect(mutate).toHaveBeenCalledTimes(1);
    cleanup();

    query = { isLoading: false, isError: true };
    renderCard();
    expect(screen.getByText("Couldn't load the intent.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(refetch).toHaveBeenCalledTimes(1);
    cleanup();

    query = { data: loaded, isLoading: false, isError: false };
    detectState = { isPending: true, isError: false, error: null };
    renderCard();
    expect(screen.getByRole("button", { name: /Re-detect/ })).toBeDisabled();
  });

  it("keeps the previous intent and shows the server error inline when detection fails", () => {
    detectState = { isPending: false, isError: true, error: new Error("OPENROUTER_API_KEY is not configured") };
    renderCard();
    expect(screen.getByText("“Add rate limiting to the public API”")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("OPENROUTER_API_KEY is not configured");
  });
});
