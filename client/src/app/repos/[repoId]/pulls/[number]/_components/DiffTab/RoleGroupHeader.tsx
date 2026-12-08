/* RoleGroupHeader — the header above one Smart Diff role group: a chevron that
   collapses the section, coloured square, role name, subtitle and, on the right,
   the section's files-with-findings count, its file count and an expand/collapse-all button. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon, SEV } from "@devdigest/ui";
import type { FileRole } from "@/lib/file-role";
import type { FindingSummary } from "@/lib/diff-findings";

/** One colour per role (theme tokens). */
const ROLE_COLOR: Record<FileRole, string> = {
  core: "var(--accent)",
  tests: "var(--ok)",
  wiring: "var(--warn)",
  docs: "var(--sugg)",
  boilerplate: "var(--text-muted)",
};

const chevronBtn: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 2,
  border: "none",
  background: "transparent",
  color: "var(--text-muted)",
  cursor: "pointer",
};

export function RoleGroupHeader({
  role,
  count,
  expanded,
  onToggle,
  findings,
  allOpen,
  onToggleAll,
}: {
  role: FileRole;
  count: number;
  /** Whether the section's file cards are rendered. */
  expanded: boolean;
  onToggle: () => void;
  /** Files in the section with findings (count + most severe); null when none or findings are hidden. */
  findings: FindingSummary | null;
  /** True when the section's last expand/collapse-all choice was "expand". */
  allOpen: boolean;
  onToggleAll: () => void;
}) {
  const t = useTranslations("prReview");
  const roleName = t(`smartDiff.role.${role}.name`);
  const Chevron = expanded ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "18px 0 10px" }}>
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={t("smartDiff.toggleSection", { role: roleName })}
        onClick={onToggle}
        style={chevronBtn}
      >
        <Chevron size={14} />
      </button>
      <span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: ROLE_COLOR[role], flexShrink: 0 }} />
      <h3 style={{ margin: 0, fontSize: 13.5, fontWeight: 600, color: "var(--text-primary)" }}>{roleName}</h3>
      <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{t(`smartDiff.role.${role}.subtitle`)}</span>
      <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 10 }}>
        {findings && (
          <span
            role="img"
            aria-label={t("smartDiff.sectionFindingFiles", { count: findings.count })}
            data-severity={findings.severity}
            className="tnum"
            style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 600, color: SEV[findings.severity].c }}
          >
            <span style={{ width: 7, height: 7, borderRadius: 999, background: SEV[findings.severity].c }} />
            {t("smartDiff.sectionFindingFiles", { count: findings.count })}
          </span>
        )}
        <span className="tnum" style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {t("smartDiff.groupCount", { count })}
        </span>
        <Button
          kind="ghost"
          size="sm"
          icon="ChevronsUpDown"
          aria-label={allOpen ? t("smartDiff.collapseAllFiles") : t("smartDiff.expandAllFiles")}
          title={allOpen ? t("smartDiff.collapseAllFiles") : t("smartDiff.expandAllFiles")}
          onClick={onToggleAll}
        />
      </span>
    </div>
  );
}
