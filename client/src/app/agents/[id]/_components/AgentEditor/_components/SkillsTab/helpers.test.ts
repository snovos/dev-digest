import { describe, it, expect } from "vitest";
import { orderRows, reorderIds, toggledIds } from "./helpers";

describe("agent skills ordering helpers", () => {
  it("orders link rows ascending by order without mutating the input", () => {
    const rows = [
      { agent_id: "a", skill_id: "s2", order: 1 },
      { agent_id: "a", skill_id: "s1", order: 0 },
    ];
    expect(orderRows(rows).map((r) => r.skill_id)).toEqual(["s1", "s2"]);
    expect(rows[0]!.skill_id).toBe("s2");
  });

  it("appends on check and removes on uncheck, without duplicates", () => {
    expect(toggledIds(["a", "b"], "c", true)).toEqual(["a", "b", "c"]);
    expect(toggledIds(["a", "b"], "b", true)).toEqual(["a", "b"]);
    expect(toggledIds(["a", "b"], "a", false)).toEqual(["b"]);
  });

  it("moves an item to the drop position and ignores no-op or out-of-range drops", () => {
    expect(reorderIds(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(reorderIds(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(reorderIds(["a", "b"], 1, 1)).toEqual(["a", "b"]);
    expect(reorderIds(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});
