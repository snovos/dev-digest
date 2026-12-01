"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, IconBtn, ProgressBar, TextInput } from "@devdigest/ui";
import type { ConventionCandidate, ConventionStatus } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";
import { confidenceColor, evidenceLabel } from "./helpers";

/** One convention: rule (editable), proof snippet linking to GitHub, confidence, Accept/Reject toggles. */
export function ConventionCard({
  convention: c,
  repoFullName,
  busy,
  onStatus,
  onRule,
  onCopied,
}: {
  convention: ConventionCandidate;
  repoFullName: string;
  busy?: boolean;
  onStatus: (status: ConventionStatus) => void;
  onRule: (rule: string) => Promise<boolean>;
  onCopied?: () => void;
}) {
  const t = useTranslations("conventions");
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(c.rule);
  const accepted = c.status === "accepted";
  const rejected = c.status === "rejected";
  const url = githubBlobUrl(repoFullName, c.commit_sha, c.evidence_path, c.evidence_start_line, c.evidence_end_line);
  const label = evidenceLabel(c.evidence_path, c.evidence_start_line, c.evidence_end_line);

  const save = async () => {
    const next = draft.trim();
    if (!next || next === c.rule) {
      setEditing(false);
      setDraft(c.rule);
      return;
    }
    if (await onRule(next)) setEditing(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(c.evidence_snippet);
      onCopied?.();
    } catch {
      /* clipboard unavailable (insecure context) — nothing to do */
    }
  };

  return (
    <article
      data-testid={`convention-${c.name}`}
      style={{
        display: "flex",
        gap: 20,
        padding: 20,
        borderRadius: 12,
        background: "var(--bg-elevated)",
        border: "1px solid var(--border)",
        borderLeft: `3px solid ${accepted ? "var(--ok)" : "var(--border)"}`,
        opacity: rejected ? 0.55 : 1,
      }}
    >
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {editing ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{ flex: 1 }}>
              <TextInput value={draft} onChange={setDraft} />
            </div>
            <Button size="sm" kind="primary" onClick={save} disabled={busy}>
              {t("card.save")}
            </Button>
            <Button
              size="sm"
              kind="ghost"
              onClick={() => {
                setEditing(false);
                setDraft(c.rule);
              }}
            >
              {t("card.cancel")}
            </Button>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <h3 style={{ margin: 0, flex: 1, fontSize: 16, fontWeight: 600, fontStyle: "italic" }}>{c.rule}</h3>
            {!rejected && (
              <IconBtn
                icon="Edit"
                label={t("card.edit")}
                size={26}
                onClick={() => {
                  setDraft(c.rule);
                  setEditing(true);
                }}
              />
            )}
          </div>
        )}

        <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden", background: "var(--code-bg, var(--bg-surface))" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 12px",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title={t("card.openOnGithub")}
              style={{ flex: 1, fontFamily: "var(--font-mono)", fontSize: 12.5, color: "var(--text-secondary)", textDecoration: "none" }}
            >
              {label}
            </a>
            <IconBtn icon="Copy" label={t("card.copy")} size={24} onClick={copy} />
          </div>
          <pre style={{ margin: 0, padding: "12px 16px", fontFamily: "var(--font-mono)", fontSize: 12.5, overflowX: "auto" }}>
            {c.evidence_snippet}
          </pre>
        </div>

        {c.confidence !== null && (
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12.5, color: "var(--text-muted)" }}>
            <span>{t("card.confidence")}</span>
            <div style={{ width: 140 }} data-testid="confidence-bar" data-color={confidenceColor(c.confidence)}>
              <ProgressBar value={Math.round(c.confidence * 100)} color={confidenceColor(c.confidence)} />
            </div>
            <span>{Math.round(c.confidence * 100)}%</span>
          </div>
        )}
      </div>

      <div style={{ width: 200, flexShrink: 0, display: "flex", flexDirection: "column", gap: 8 }}>
        <Button
          kind="positive"
          icon="Check"
          aria-pressed={accepted}
          onClick={() => onStatus(accepted ? "pending" : "accepted")}
          disabled={busy}
        >
          {accepted ? t("card.accepted") : t("card.accept")}
        </Button>
        <Button
          kind="danger"
          icon="X"
          aria-pressed={rejected}
          onClick={() => onStatus(rejected ? "pending" : "rejected")}
          disabled={busy}
        >
          {rejected ? t("card.rejected") : t("card.reject")}
        </Button>
      </div>
    </article>
  );
}
