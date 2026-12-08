import { describe, it, expect } from "vitest";
import { buildFindingMarkers, lineFindingsFor, lineMarkersFor, summarizeFindingFiles, summarizeFindings } from "./diff-findings";

type Input = Parameters<typeof buildFindingMarkers>[0][number];

let seq = 0;
function finding(over: Partial<Input>): Input {
  seq += 1;
  return {
    id: `f${seq}`,
    title: `finding ${seq}`,
    file: "src/a.ts",
    start_line: 1,
    end_line: 1,
    severity: "WARNING",
    dismissed_at: null,
    ...over,
  };
}

describe("buildFindingMarkers", () => {
  it("skips dismissed findings (AC7)", () => {
    const markers = buildFindingMarkers([
      finding({ file: "src/a.ts", dismissed_at: "2026-12-01T00:00:00Z" }),
      finding({ file: "src/b.ts" }),
    ]);
    expect(markers.has("src/a.ts")).toBe(false);
    expect(markers.get("src/b.ts")?.count).toBe(1);
  });
});

describe("summarizeFindingFiles", () => {
  it("counts files with findings, ignoring dismissed ones, and keeps the most severe severity (AC11, AC14)", () => {
    const markers = buildFindingMarkers([
      finding({ file: "src/a.ts", severity: "WARNING" }),
      finding({ file: "src/a.ts", severity: "CRITICAL" }),
      finding({ file: "src/b.ts", severity: "WARNING" }),
      finding({ file: "src/b.ts", severity: "CRITICAL", dismissed_at: "2026-12-01T00:00:00Z" }),
      finding({ file: "src/c.ts", severity: "SUGGESTION", dismissed_at: "2026-12-01T00:00:00Z" }),
    ]);
    const entries = ["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts"].map((p) => markers.get(p));
    expect(summarizeFindingFiles(entries)).toEqual({ count: 2, severity: "CRITICAL" });
    expect(summarizeFindingFiles([markers.get("src/c.ts"), undefined])).toBeNull();
  });
});

describe("summarizeFindings", () => {
  it("totals findings across files and keeps the most severe severity (AC14)", () => {
    const markers = buildFindingMarkers([
      finding({ file: "src/a.ts", severity: "WARNING" }),
      finding({ file: "src/a.ts", severity: "CRITICAL" }),
      finding({ file: "src/b.ts", severity: "WARNING" }),
      finding({ file: "src/b.ts", severity: "CRITICAL", dismissed_at: "2026-12-01T00:00:00Z" }),
    ]);
    expect(summarizeFindings([markers.get("src/a.ts"), markers.get("src/b.ts"), markers.get("src/c.ts")])).toEqual({
      count: 3,
      severity: "CRITICAL",
    });
  });

  it("returns null when there are no findings", () => {
    expect(summarizeFindings([undefined])).toBeNull();
  });
});

describe("lineMarkersFor", () => {
  it("marks every rendered line of the range", () => {
    const m = buildFindingMarkers([finding({ start_line: 3, end_line: 4 })]).get("src/a.ts");
    expect(lineMarkersFor(m, [2, 3, 4, 5])).toEqual([null, { severity: "WARNING" }, { severity: "WARNING" }, null]);
  });

  it("lets the most severe finding set the marker on a shared line (AC6)", () => {
    const m = buildFindingMarkers([
      finding({ start_line: 7, end_line: 7, severity: "SUGGESTION" }),
      finding({ start_line: 7, end_line: 7, severity: "CRITICAL" }),
    ]).get("src/a.ts");
    expect(lineMarkersFor(m, [7])).toEqual([{ severity: "CRITICAL" }]);
  });

  it("puts no marker on deleted lines or unmatched ranges, but still counts them (AC11)", () => {
    const markers = buildFindingMarkers([finding({ start_line: 10, end_line: 10 }), finding({ start_line: 99, end_line: 99 })]);
    const m = markers.get("src/a.ts");
    // index 1 is a deleted line (no new side) — old-side line 10 must not match.
    expect(lineMarkersFor(m, [9, undefined, 11])).toEqual([null, null, null]);
    expect(lineFindingsFor(m, [9, undefined, 11])).toEqual([[], [], []]);
    expect(summarizeFindings([m])).toEqual({ count: 2, severity: "WARNING" });
  });
});

describe("lineFindingsFor", () => {
  it("anchors each finding on its first rendered line, most severe first (AC6)", () => {
    const sugg = finding({ start_line: 3, end_line: 3, severity: "SUGGESTION" });
    const crit = finding({ start_line: 2, end_line: 5, severity: "CRITICAL" });
    const m = buildFindingMarkers([sugg, crit]).get("src/a.ts");
    // line 2 is not rendered, so the critical one anchors on line 3 with the suggestion
    expect(lineFindingsFor(m, [1, 3, 4]).map((l) => l.map((f) => f.id))).toEqual([[], [crit.id, sugg.id], []]);
  });
});
