import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { vi } from "vitest";
import { ToastProvider } from "@/lib/toast";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent } from "@devdigest/shared";
import messages from "../../../messages/en/agents.json";
import { AgentCard } from "./AgentCard";
import { modelColor, paletteColor } from "./helpers";
import { MODEL_COLOR, MODEL_PALETTE } from "./constants";

afterEach(cleanup);

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function renderWithIntl(ui: React.ReactElement) {
  const qc = new QueryClient();
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("AgentCard (smoke)", () => {
  it("renders the agent name, model chip, skill count and usage footer", () => {
    renderWithIntl(
      <AgentCard
        ag={AGENT}
        usage={{ id: "ag1", skill_count: 3, runs: 142, accept_rate: 0.78, avg_cost: 0.04 }}
      />,
    );
    expect(screen.getByText("Security Reviewer")).toBeInTheDocument();
    expect(screen.getByText("gpt-4.1")).toBeInTheDocument();
    expect(screen.getByText("3 skills")).toBeInTheDocument();
    expect(screen.getByText("142 runs")).toBeInTheDocument();
    expect(screen.getByText("78% accept")).toHaveStyle({ color: "var(--ok)" });
    expect(screen.getByText("$0.04 avg")).toBeInTheDocument();
  });

  it("shows dashes in the footer when there are no decisions or priced runs yet", () => {
    renderWithIntl(
      <AgentCard ag={AGENT} usage={{ id: "ag1", skill_count: 0, runs: 0, accept_rate: null, avg_cost: null }} />,
    );
    expect(screen.getByText("0 runs")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(2);
  });

  it("falls back to a translated placeholder when description is empty", () => {
    renderWithIntl(<AgentCard ag={{ ...AGENT, description: "" }} />);
    expect(screen.getByText("No description")).toBeInTheDocument();
  });
});

describe("AgentCard delete", () => {
  it("opens a confirm dialog instead of window.confirm, without opening the agent", () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    const onClick = vi.fn();
    renderWithIntl(<AgentCard ag={AGENT} onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete agent" }));
    expect(screen.getByText('Delete "Security Reviewer"?')).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.queryByText('Delete "Security Reviewer"?')).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });
});

describe("model colours", () => {
  it("keeps the fixed colour for known models", () => {
    expect(modelColor("gpt-4o")).toBe(MODEL_COLOR["gpt-4o"]);
  });

  it("gives unknown models a stable palette colour, never the grey fallback", () => {
    const first = modelColor("deepseek/deepseek-v4-flash");
    expect(first).toBe(modelColor("deepseek/deepseek-v4-flash"));
    expect(MODEL_PALETTE).toContain(first);
    expect(paletteColor("anthropic/claude")).toMatch(/^#/);
  });
});
