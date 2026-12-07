import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrFile, ReviewRecord } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";

let reviews: ReviewRecord[];
const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@/lib/hooks/reviews", () => ({
  usePrReviews: () => ({ data: reviews, isLoading: false }),
  usePrComments: () => ({ data: [] }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useFindingAction: () => ({ isPending: false, mutate }),
}));

import { DiffTab } from "./DiffTab";

/** A file whose patch adds `n` new lines, each with the text `<tag> line <k>`. */
function file(path: string, tag: string, n = 5): PrFile {
  const body = Array.from({ length: n }, (_, k) => `+${tag} line ${k + 1}`).join("\n");
  return { path, additions: n, deletions: 0, patch: `@@ -0,0 +1,${n} @@\n${body}` };
}

function finding(over: Partial<FindingRecord>): FindingRecord {
  return {
    id: Math.random().toString(36),
    severity: "WARNING",
    category: "bug",
    title: "t",
    file: "src/a.ts",
    start_line: 1,
    end_line: 1,
    rationale: "Because of reasons",
    suggestion: "Do it differently",
    confidence: 0.9,
    review_id: "rev-1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  } as FindingRecord;
}

function review(findings: FindingRecord[]): ReviewRecord {
  return {
    id: "rev-1",
    pr_id: "pr-1",
    agent_id: null,
    run_id: null,
    kind: "review",
    verdict: null,
    summary: null,
    score: null,
    model: null,
    created_at: "2026-12-01T00:00:00Z",
    findings,
  };
}

function tree(files: PrFile[]) {
  return (
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }} timeZone="UTC">
      <DiffTab prId="pr-1" filesCount={files.length} files={files} />
    </NextIntlClientProvider>
  );
}

/** Renders the tab; `rerender()` re-runs it against the current `reviews` (a refetch). */
function renderTab(files: PrFile[]) {
  const r = render(tree(files));
  return { rerender: () => r.rerender(tree(files)) };
}

/** Asserts the elements appear in this document order. */
function expectInOrder(els: HTMLElement[]) {
  for (let i = 1; i < els.length; i++) {
    expect(els[i - 1]!.compareDocumentPosition(els[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }
}

function groupNames() {
  return screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
}

function row(text: string) {
  // The line text sits directly inside the row element that carries the marker.
  return screen.getByText(text).closest("div")! as HTMLElement;
}

/** The header row of a Smart order section. */
function section(name: string) {
  return screen.getByRole("heading", { level: 3, name }).parentElement! as HTMLElement;
}

/** Every finding marker: file chips, section counts, bars/tints and line icons. */
function anyFindingMarker() {
  return (
    screen.queryAllByRole("img", { name: /finding/ }).length > 0 ||
    document.querySelector("[data-finding]") != null ||
    screen.queryAllByRole("button", { name: /^(blocker|warning|suggestion): / }).length > 0
  );
}

function card(id: string) {
  return document.querySelector(`[data-finding-id="${id}"]`) as HTMLElement | null;
}

const mixed: PrFile[] = [
  file("README.md", "readme"),
  file("pnpm-lock.yaml", "lock"),
  file("src/server.ts", "server"),
  file("src/a.test.ts", "test"),
  file("src/billing.ts", "billing"),
];

beforeEach(() => {
  reviews = [];
  mutate.mockReset();
});
afterEach(cleanup);

describe("DiffTab (Smart Diff)", () => {
  it("defaults to Smart order with role groups in order, headers and totals (AC1, AC2)", () => {
    renderTab(mixed);

    const group = screen.getByRole("group", { name: "Diff order" });
    expect(within(group).getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "false");

    expect(groupNames()).toEqual(["Core logic", "Tests", "Wiring", "Docs", "Boilerplate"]);
    expect(screen.getByText("The substance of the change — review closely")).toBeInTheDocument();
    expect(screen.getByText("Generated / mechanical — skim")).toBeInTheDocument();
    expect(screen.getAllByText("1 file")).toHaveLength(5);
    expect(screen.getByText("Reviewer-ordered diff")).toBeInTheDocument();
    expect(screen.getByText("5 files · +25 −0")).toBeInTheDocument();
    expectInOrder(["src/billing.ts", "src/a.test.ts", "src/server.ts", "README.md", "pnpm-lock.yaml"].map((p) => screen.getByText(p)));
  });

  it("omits empty groups", () => {
    renderTab([file("src/billing.ts", "billing"), file("README.md", "readme")]);
    expect(groupNames()).toEqual(["Core logic", "Docs"]);
  });

  it("switches to API order without group headers and back (AC3)", () => {
    renderTab(mixed);

    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(groupNames()).toEqual([]);
    expect(screen.queryByText("Reviewer-ordered diff")).not.toBeInTheDocument();
    expectInOrder(mixed.map((f) => screen.getByText(f.path)));

    fireEvent.click(screen.getByRole("button", { name: "Smart order" }));
    expect(groupNames()).toEqual(["Core logic", "Tests", "Wiring", "Docs", "Boilerplate"]);
  });

  it("marks a warning finding with a chip, amber bar and tint, and one line icon (AC5)", () => {
    reviews = [review([finding({ file: "src/a.ts", start_line: 3, end_line: 4, severity: "WARNING", title: "Null check" })])];
    renderTab([file("src/a.ts", "a"), file("src/b.ts", "b")]);

    const chips = screen.getAllByRole("img", { name: "1 finding, most severe warning" });
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveTextContent("1");
    expect(row("a line 2")).not.toHaveAttribute("data-finding");
    for (const line of ["a line 3", "a line 4"]) {
      expect(row(line)).toHaveAttribute("data-finding", "WARNING");
      expect(row(line)).toHaveStyle({ background: "var(--warn-bg)" });
    }
    expect(within(row("a line 3")).getByRole("button", { name: "warning: Null check" })).toHaveAttribute("aria-expanded", "false");
    expect(within(row("a line 4")).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^warning: / })).toHaveLength(1);
    // the v1 text label is gone
    expect(screen.queryByTestId("finding-label")).not.toBeInTheDocument();
  });

  it("puts the blocker first on a shared line and in the file chip (AC6)", () => {
    reviews = [
      review([
        finding({ file: "src/a.ts", start_line: 2, end_line: 2, severity: "SUGGESTION", title: "Rename" }),
        finding({ file: "src/a.ts", start_line: 2, end_line: 2, severity: "CRITICAL", title: "Leak" }),
      ]),
    ];
    renderTab([file("src/a.ts", "a")]);

    expect(row("a line 2")).toHaveAttribute("data-finding", "CRITICAL");
    expect(row("a line 2")).toHaveStyle({ background: "var(--crit-bg)" });
    expect(within(row("a line 2")).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "blocker: Leak",
      "suggestion: Rename",
    ]);
    expect(screen.getByRole("img", { name: "2 findings, most severe blocker" })).toHaveTextContent("2");
  });

  it("ignores dismissed findings everywhere (AC7)", () => {
    reviews = [review([finding({ file: "src/b.ts", start_line: 1, end_line: 1, dismissed_at: "2026-12-02T00:00:00Z" })])];
    renderTab([file("src/a.ts", "a"), file("src/b.ts", "b")]);

    expect(anyFindingMarker()).toBe(false);
    expect(screen.queryByRole("button", { name: /findings/i })).not.toBeInTheDocument();
  });

  it("hides every marker and open card, then brings markers back with no card open (AC8)", () => {
    const f = finding({ file: "src/a.ts", start_line: 1, end_line: 1, title: "Typo" });
    reviews = [review([f])];
    renderTab([file("src/a.ts", "a")]);
    fireEvent.click(screen.getByRole("button", { name: "warning: Typo" }));
    expect(card(f.id)).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hide findings" }));
    expect(anyFindingMarker()).toBe(false);
    expect(card(f.id)).toBeNull();
    // hiding findings does not re-collapse the file
    expect(screen.getByText("a line 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show findings" }));
    expect(screen.getByRole("img", { name: "1 finding, most severe warning" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "1 finding" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "warning: Typo" })).toHaveAttribute("aria-expanded", "false");
    expect(card(f.id)).toBeNull();
  });

  it("expands by role, plus any file with findings, in both orders (AC9)", () => {
    reviews = [review([finding({ file: "src/config.ts", start_line: 1, end_line: 1 })])];
    const files = [
      file("src/billing.ts", "billing"),
      file("src/a.test.ts", "test"),
      file("src/server.ts", "server"),
      file("src/config.ts", "config"),
      file("README.md", "readme"),
      file("pnpm-lock.yaml", "lock"),
    ];
    const expectExpansion = () => {
      for (const tag of ["billing", "test", "config"]) expect(screen.getByText(`${tag} line 1`)).toBeInTheDocument();
      for (const tag of ["server", "readme", "lock"]) expect(screen.queryByText(`${tag} line 1`)).not.toBeInTheDocument();
    };

    renderTab(files);
    expectExpansion();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expectExpansion();
  });

  it("has no findings toggle without findings and expands by role only (AC10)", () => {
    renderTab(mixed);

    expect(screen.queryByRole("button", { name: /findings/i })).not.toBeInTheDocument();
    expect(screen.getByText("billing line 1")).toBeInTheDocument();
    expect(screen.getByText("test line 1")).toBeInTheDocument();
    expect(screen.queryByText("server line 1")).not.toBeInTheDocument();
    expect(screen.queryByText("readme line 1")).not.toBeInTheDocument();
  });

  it("counts a finding with no rendered line in the chip and section, with no line marker (AC11)", () => {
    // new side has only line 1; old-side lines 2-3 are deleted
    const deletedOnly: PrFile = { path: "src/a.ts", additions: 0, deletions: 2, patch: "@@ -1,3 +1,1 @@\n ctx line\n-del a\n-del b" };
    reviews = [
      review([
        finding({ file: "src/a.ts", start_line: 2, end_line: 2, title: "On a deleted line" }),
        finding({ file: "src/a.ts", start_line: 40, end_line: 40, title: "Out of the patch" }),
      ]),
    ];
    renderTab([deletedOnly]);

    expect(screen.getByRole("img", { name: "2 findings, most severe warning" })).toBeInTheDocument();
    expect(within(section("Core logic")).getByRole("img", { name: "2 findings" })).toBeInTheDocument();
    expect(document.querySelector("[data-finding]")).toBeNull();
    expect(screen.queryByRole("button", { name: /^warning: / })).not.toBeInTheDocument();
  });

  it("collapses and expands one section from its chevron (AC12)", () => {
    renderTab(mixed);
    const chevron = screen.getByRole("button", { name: "Collapse or expand Core logic" });
    expect(chevron).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(chevron);
    expect(chevron).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("src/billing.ts")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Core logic" })).toBeInTheDocument();
    expect(screen.getByText("test line 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse or expand Tests" })).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(chevron);
    expect(chevron).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("billing line 1")).toBeInTheDocument();
  });

  it("expands and collapses every file in one section only (AC13)", () => {
    renderTab([file("src/billing.ts", "billing"), file("src/server.ts", "server"), file("src/config.ts", "config"), file("README.md", "readme")]);
    expect(screen.queryByText("server line 1")).not.toBeInTheDocument();

    fireEvent.click(within(section("Wiring")).getByRole("button", { name: "Expand all files" }));
    expect(screen.getByText("server line 1")).toBeInTheDocument();
    expect(screen.getByText("config line 1")).toBeInTheDocument();
    expect(within(section("Wiring")).getByRole("button", { name: "Collapse all files" })).toBeInTheDocument();
    expect(screen.getByText("billing line 1")).toBeInTheDocument();
    expect(screen.queryByText("readme line 1")).not.toBeInTheDocument();

    fireEvent.click(within(section("Wiring")).getByRole("button", { name: "Collapse all files" }));
    expect(screen.queryByText("server line 1")).not.toBeInTheDocument();
    expect(screen.queryByText("config line 1")).not.toBeInTheDocument();
    expect(screen.getByText("billing line 1")).toBeInTheDocument();

    // a single file can still be opened afterwards
    fireEvent.click(screen.getByText("src/server.ts"));
    expect(screen.getByText("server line 1")).toBeInTheDocument();
  });

  it("shows the section finding count with the most severe colour before the file count (AC14)", () => {
    reviews = [
      review([
        finding({ file: "src/billing.ts", severity: "CRITICAL" }),
        finding({ file: "src/billing.ts", severity: "WARNING", start_line: 2, end_line: 2 }),
        finding({ file: "src/cart.ts", severity: "WARNING" }),
        finding({ file: "src/cart.ts", severity: "CRITICAL", start_line: 3, end_line: 3, dismissed_at: "2026-12-02T00:00:00Z" }),
      ]),
    ];
    renderTab([file("src/billing.ts", "billing"), file("src/cart.ts", "cart"), file("src/a.test.ts", "test")]);

    const count = within(section("Core logic")).getByRole("img", { name: "3 findings" });
    expect(count).toHaveTextContent("3");
    expect(count).toHaveAttribute("data-severity", "CRITICAL");
    expectInOrder([count, within(section("Core logic")).getByText("2 files")]);
    expect(within(section("Tests")).queryByRole("img", { name: /finding/ })).not.toBeInTheDocument();
  });

  (["smart", "original"] as const).forEach((order) => {
    it(`opens finding cards under their line from the line icon, in ${order} order (AC15)`, () => {
      const a = finding({ file: "src/a.ts", start_line: 3, end_line: 4, title: "Null check", category: "bug", confidence: 0.9 });
      const b = finding({ file: "src/a.ts", start_line: 5, end_line: 5, severity: "SUGGESTION", title: "Rename" });
      reviews = [review([a, b])];
      renderTab([file("src/a.ts", "a")]);
      if (order === "original") fireEvent.click(screen.getByRole("button", { name: "Original order" }));

      const icon = screen.getByRole("button", { name: "warning: Null check" });
      fireEvent.click(icon);
      expect(icon).toHaveAttribute("aria-expanded", "true");
      const c = card(a.id)!;
      expectInOrder([row("a line 3"), c, row("a line 4")]);
      for (const text of ["Null check", "bug", "src/a.ts:3-4", "90", "Because of reasons", "Suggested fix", "Do it differently", "Accept", "Dismiss"]) {
        expect(within(c).getByText(text, { exact: false })).toBeInTheDocument();
      }

      // a second finding's card opens alongside the first
      fireEvent.click(screen.getByRole("button", { name: "suggestion: Rename" }));
      expect(card(a.id)).not.toBeNull();
      expect(card(b.id)).not.toBeNull();

      // the icon closes it again, and so does the card header
      fireEvent.click(icon);
      expect(card(a.id)).toBeNull();
      expect(icon).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(within(card(b.id)!).getByText("Rename"));
      expect(card(b.id)).toBeNull();
    });
  });

  it("dismisses from the inline card and drops the finding's markers after the refetch (AC16)", () => {
    const a = finding({ id: "fa", file: "src/a.ts", start_line: 2, end_line: 2, title: "Null check" });
    const other = finding({ id: "fb", file: "src/a.ts", start_line: 4, end_line: 4, severity: "SUGGESTION", title: "Rename" });
    reviews = [review([a, other])];
    const { rerender } = renderTab([file("src/a.ts", "a")]);
    fireEvent.click(screen.getByRole("button", { name: "warning: Null check" }));

    fireEvent.click(within(card("fa")!).getByRole("button", { name: "Dismiss" }));
    expect(mutate).toHaveBeenCalledWith({ findingId: "fa", action: "dismiss", prId: "pr-1" });

    reviews = [review([{ ...a, dismissed_at: "2026-12-06T00:00:00Z" }, other])];
    rerender();
    expect(screen.queryByRole("button", { name: "warning: Null check" })).not.toBeInTheDocument();
    expect(card("fa")).toBeNull();
    expect(row("a line 2")).not.toHaveAttribute("data-finding");
    expect(screen.getByRole("img", { name: "1 finding, most severe suggestion" })).toBeInTheDocument();
    expect(within(section("Core logic")).getByRole("img", { name: "1 finding" })).toBeInTheDocument();
  });

  it("accepts from the inline card and keeps the line's markers (AC17)", () => {
    const a = finding({ id: "fa", file: "src/a.ts", start_line: 2, end_line: 2, title: "Null check" });
    reviews = [review([a])];
    const { rerender } = renderTab([file("src/a.ts", "a")]);
    fireEvent.click(screen.getByRole("button", { name: "warning: Null check" }));

    fireEvent.click(within(card("fa")!).getByRole("button", { name: "Accept" }));
    expect(mutate).toHaveBeenCalledWith({ findingId: "fa", action: "accept", prId: "pr-1" });

    reviews = [review([{ ...a, accepted_at: "2026-12-06T00:00:00Z" }])];
    rerender();
    expect(row("a line 2")).toHaveAttribute("data-finding", "WARNING");
    expect(screen.getByRole("button", { name: "warning: Null check" })).toBeInTheDocument();
    expect(within(card("fa")!).getByText("accepted")).toBeInTheDocument();
  });
});
