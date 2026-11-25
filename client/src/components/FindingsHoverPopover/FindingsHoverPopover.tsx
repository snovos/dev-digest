"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV, type Severity } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { SeverityCounts } from "@/components/SeverityCounts";
import type { SeverityTally } from "@/lib/severity-tally";
import { usePrReviews } from "@/lib/hooks/reviews";

const ORDER: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];

const lines = (f: Pick<FindingRecord, "start_line" | "end_line">) =>
  f.start_line === f.end_line ? `${f.start_line}` : `${f.start_line}-${f.end_line}`;

/**
 * Severity counters that open a popover listing the PR's findings on hover.
 * The findings are fetched only while the popover is open (prId is passed as
 * null otherwise), and React Query caches them. Clicks inside the popover do not
 * reach the surrounding row, so they don't navigate.
 */
export function FindingsHoverPopover({
  prId,
  counts,
  emptyLabel,
}: {
  prId: string | null | undefined;
  counts: SeverityTally | null | undefined;
  emptyLabel: string;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(false);
  const { data: reviews, isLoading } = usePrReviews(open && counts ? prId : null);

  if (!counts) return <SeverityCounts counts={null} emptyLabel={emptyLabel} />;

  const findings: FindingRecord[] = (reviews ?? []).flatMap((r) => r.findings);
  const sorted = [...findings].sort((a, b) => ORDER.indexOf(a.severity as Severity) - ORDER.indexOf(b.severity as Severity));

  return (
    <span
      style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <SeverityCounts counts={counts} emptyLabel={emptyLabel} />
      {open && (
        <div
          role="dialog"
          aria-label={t("findings.popoverLabel")}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            left: 0,
            zIndex: 40,
            width: 340,
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-strong)",
            borderRadius: 10,
            boxShadow: "var(--shadow-modal)",
            padding: "12px 14px",
            textAlign: "left",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8 }}>
            {t("findings.modalTitle", { count: findings.length })}
          </div>
          {isLoading ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("findings.loading")}</div>
          ) : (
            <div style={{ maxHeight: 260, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
              {sorted.map((f) => {
                const I = Icon[SEV[f.severity as Severity]?.icon ?? "Info"];
                return (
                  <div key={f.id} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                    <I size={13} style={{ color: SEV[f.severity as Severity]?.c, marginTop: 2, flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {f.title}
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {f.file}:{lines(f)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </span>
  );
}
