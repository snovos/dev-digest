import { describe, it, expect } from "vitest";
import { IntentSource } from "@devdigest/shared";
import { CHIP_ORDER, orderedSourceChips } from "./intent";

describe("orderedSourceChips", () => {
  it("chip order matches the vendored IntentSource enum", () => {
    expect([...CHIP_ORDER]).toEqual(IntentSource.options);
  });

  it("orders chips as documented regardless of input order", () => {
    expect(
      orderedSourceChips(["title", "commits", "description", "linked_doc", "ticket_ref", "linked_issue", "diff_structure"], false),
    ).toEqual(["description", "linked_issue", "ticket_ref", "linked_doc", "commits", "title", "diff_structure"]);
  });

  it("replaces Title and Diff structure with one fallback chip", () => {
    expect(orderedSourceChips(["diff_structure", "commits", "title"], true)).toEqual(["commits", "fallback"]);
  });
});
