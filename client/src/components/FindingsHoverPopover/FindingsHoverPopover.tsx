"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { CircleAlert } from "lucide-react";
import {
  SeverityBadge,
  CategoryTag,
  ConfidenceNum,
  type Severity,
} from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { SeverityCounts } from "@/components/SeverityCounts";
import type { SeverityTally } from "@/lib/severity-tally";
import { usePrReviews } from "@/lib/hooks/reviews";

const ORDER: Severity[] = ["CRITICAL", "WARNING", "SUGGESTION"];
const POPOVER_WIDTH = 360;
const EDGE_GAP = 8;
const CLOSE_DELAY_MS = 120;

const lineLabel = (f: Pick<FindingRecord, "start_line" | "end_line">) =>
  f.start_line === f.end_line ? `${f.start_line}` : `${f.start_line}-${f.end_line}`;

/**
 * Severity counters that open a popover listing the PR's findings on hover.
 * The list matches the Agent runs findings modal rows: severity badge, title,
 * category, file and line, confidence, and the rationale clamped to two lines.
 *
 * With no findings the counters show `emptyLabel` and nothing opens on hover.
 * The findings are fetched only while the popover is open (prId is passed as
 * null otherwise), and React Query caches them. Clicks inside the popover do not
 * reach the surrounding row, so they don't navigate.
 *
 * The popover is rendered into document.body with fixed positioning. The PR list
 * sits in containers with overflow: hidden, which would crop an absolutely
 * positioned popover. It closes on scroll or resize, because its position is
 * measured once when it opens.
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
  const anchorRef = React.useRef<HTMLSpanElement>(null);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);
  const total = counts ? counts.critical + counts.warning + counts.suggestion : 0;
  const hasFindings = total > 0;
  const { data: reviews, isLoading } = usePrReviews(open && hasFindings ? prId : null);

  const show = () => {
    clearTimeout(closeTimer.current);
    const rect = anchorRef.current?.getBoundingClientRect();
    if (rect) {
      const maxLeft = window.innerWidth - POPOVER_WIDTH - EDGE_GAP;
      setPos({
        top: rect.bottom + EDGE_GAP,
        left: Math.max(EDGE_GAP, Math.min(rect.left, maxLeft)),
      });
    }
    setOpen(true);
  };
  const hide = () => {
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS);
  };

  React.useEffect(() => () => clearTimeout(closeTimer.current), []);

  React.useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (!counts || !hasFindings) {
    return <SeverityCounts counts={counts ?? null} emptyLabel={emptyLabel} />;
  }

  const findings: FindingRecord[] = (reviews ?? []).flatMap((r) => r.findings);
  const sorted = [...findings].sort(
    (a, b) => ORDER.indexOf(a.severity as Severity) - ORDER.indexOf(b.severity as Severity),
  );

  return (
    <>
      <span ref={anchorRef} style={{ display: "inline-flex" }} onMouseEnter={show} onMouseLeave={hide}>
        <SeverityCounts counts={counts} emptyLabel={emptyLabel} />
      </span>
      {open &&
        pos &&
        createPortal(
          <div
            role="dialog"
            aria-label={t("findings.popoverLabel")}
            onMouseEnter={show}
            onMouseLeave={hide}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              zIndex: 1000,
              width: POPOVER_WIDTH,
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-strong)",
              borderRadius: 10,
              boxShadow: "var(--shadow-modal)",
              padding: "14px 16px",
              textAlign: "left",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
                marginBottom: 10,
              }}
            >
              <CircleAlert size={14} />
              {t("findings.modalTitle", { count: findings.length })}
            </div>
            {isLoading ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("findings.loading")}</div>
            ) : (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 360, overflowY: "auto" }}>
                {sorted.map((f, i) => (
                  <li
                    key={f.id}
                    style={{
                      padding: "10px 0",
                      borderTop: i === 0 ? "none" : "1px solid var(--border)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span style={{ flexShrink: 0 }}>
                        <SeverityBadge severity={f.severity as Severity} compact />
                      </span>
                      <span
                        style={{
                          flex: "1 1 auto",
                          minWidth: 0,
                          fontSize: 14,
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {f.title}
                      </span>
                      <span style={{ flexShrink: 0 }}>
                        <CategoryTag category={f.category} />
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: 10,
                        alignItems: "center",
                        fontSize: 12,
                        color: "var(--text-muted)",
                        marginTop: 4,
                      }}
                    >
                      <span className="mono" style={{ color: "var(--accent)" }}>
                        {f.file}:{lineLabel(f)}
                      </span>
                      <ConfidenceNum value={f.confidence} />
                    </div>
                    <p
                      style={{
                        margin: "6px 0 0",
                        fontSize: 13,
                        color: "var(--text-secondary)",
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {f.rationale}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
