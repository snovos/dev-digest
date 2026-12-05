import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/settings.json";

vi.mock("../../../../../../../lib/hooks", () => ({
  useSettings: () => ({ data: { feature_models: {} } }),
  useUpdateSettings: () => ({ mutate: vi.fn() }),
}));
vi.mock("../../../../../../../lib/hooks/agents", () => ({
  useProviderModels: () => ({ data: [] }),
}));

import { SettingsModels } from "./SettingsModels";

afterEach(cleanup);

describe("SettingsModels", () => {
  it("shows deepseek/deepseek-v4-flash as the default for PR Review · Intent (AC24)", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ settings: messages }}>
        <SettingsModels />
      </NextIntlClientProvider>,
    );
    // Kit FormField labels are not tied to inputs, so scope by the field wrapper.
    const field = screen.getByText("PR Review · Intent").closest("label")!.parentElement!.parentElement!;
    expect(within(field).getByText("deepseek/deepseek-v4-flash")).toBeInTheDocument();
    expect(within(field).getByText("default")).toBeInTheDocument();
  });
});
