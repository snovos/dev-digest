"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, Skeleton } from "@devdigest/ui";
import type { Skill, SkillVersion } from "@devdigest/shared";
import { useRestoreSkillVersion, useSkillVersions } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { lineDiff } from "@/lib/line-diff";
import { useToast } from "@/lib/toast";

/** Published history, newest first. Diff compares a version with the one before it. */
export function SkillVersions({ skill }: { skill: Skill }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const versions = useSkillVersions(skill.id);
  const restore = useRestoreSkillVersion();
  const [openDiff, setOpenDiff] = React.useState<number | null>(null);

  if (versions.isLoading) return <Skeleton height={160} />;
  if (!versions.data || versions.data.length === 0) {
    return <EmptyState title={t("versions.empty")} />;
  }

  const list = versions.data;
  const byVersion = new Map(list.map((v) => [v.version, v]));

  const onRestore = async (v: SkillVersion) => {
    try {
      const restored = await restore.mutateAsync({ id: skill.id, version: v.version });
      toast.success(t("versions.restored", { version: v.version, current: restored.version }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("errors.generic"));
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 860 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontWeight: 600 }}>{t("versions.title")}</span>
          <Badge>{t("versions.count", { count: list.length })}</Badge>
        </div>
        <div style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{t("versions.subtitle")}</div>
      </div>
      {list.map((v) => {
        const isCurrent = v.version === skill.version;
        const previous = byVersion.get(v.version - 1);
        const diffOpen = openDiff === v.version;
        return (
          <div
            key={v.version}
            data-testid={`version-${v.version}`}
            style={{
              border: `1px solid ${isCurrent ? "var(--border-strong)" : "var(--border)"}`,
              borderRadius: 12,
              padding: 16,
              background: "var(--bg-elevated)",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span
                style={{
                  minWidth: 44,
                  height: 36,
                  padding: "0 10px",
                  borderRadius: 8,
                  display: "grid",
                  placeItems: "center",
                  fontFamily: "var(--font-mono)",
                  fontSize: 13,
                  fontWeight: 600,
                  background: isCurrent ? "var(--accent-bg)" : "var(--bg-hover)",
                  color: isCurrent ? "var(--accent-text)" : "var(--text-secondary)",
                }}
              >
                {`v${v.version}`}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 500 }}>
                  {v.note ?? <span style={{ color: "var(--text-muted)" }}>{t("versions.noNote")}</span>}
                </div>
                <div style={{ color: "var(--text-muted)", fontSize: 12.5, marginTop: 2 }}>
                  {new Date(v.created_at).toLocaleDateString()}
                </div>
              </div>
              {isCurrent ? (
                <Badge color="var(--ok)" dot>
                  {t("versions.current")}
                </Badge>
              ) : (
                <div style={{ display: "flex", gap: 8 }}>
                  <Button
                    size="sm"
                    kind="ghost"
                    icon={diffOpen ? "X" : "Eye"}
                    aria-expanded={diffOpen}
                    onClick={() => setOpenDiff(diffOpen ? null : v.version)}
                  >
                    {diffOpen ? t("versions.hide") : t("versions.diff")}
                  </Button>
                  <Button size="sm" kind="secondary" icon="History" onClick={() => onRestore(v)} disabled={restore.isPending}>
                    {t("versions.restore")}
                  </Button>
                </div>
              )}
            </div>
            {diffOpen && <VersionDiff version={v.version} current={v} previous={previous} />}
          </div>
        );
      })}
    </div>
  );
}

function VersionDiff({
  version,
  current,
  previous,
}: {
  version: number;
  current: SkillVersion;
  previous: SkillVersion | undefined;
}) {
  const t = useTranslations("skills");
  if (previous === undefined) {
    return <div style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{t("versions.diffFirst")}</div>;
  }
  const lines = lineDiff(previous.body, current.body);
  const descriptionChanged =
    previous.description !== null && current.description !== null && previous.description !== current.description;
  const changed = descriptionChanged || lines.some((l) => l.kind !== "same");
  return (
    <div>
      <div style={{ color: "var(--text-muted)", fontSize: 12.5, marginBottom: 6 }}>
        {t("versions.diffTitle", { version, previous: version - 1 })}
      </div>
      {descriptionChanged && (
        <div data-testid="description-diff" style={{ fontSize: 12.5, marginBottom: 8 }}>
          <span style={{ color: "var(--text-muted)" }}>{t("versions.descriptionChanged")} </span>
          <span style={{ textDecoration: "line-through", color: "var(--crit)" }}>{previous.description}</span>
          {" → "}
          <span style={{ color: "var(--ok)" }}>{current.description}</span>
        </div>
      )}
      {!changed ? (
        <div style={{ color: "var(--text-muted)", fontSize: 12.5 }}>{t("versions.noChanges")}</div>
      ) : !lines.some((l) => l.kind !== "same") ? null : (
        <pre data-testid="version-diff" style={{ margin: 0, fontFamily: "var(--font-mono)", fontSize: 12, whiteSpace: "pre-wrap" }}>
          {lines.map((l, i) => (
            <div
              key={i}
              style={{
                background: l.kind === "add" ? "var(--ok-bg, #052e1c)" : l.kind === "del" ? "var(--crit-bg, #2e0a0a)" : "transparent",
                color: l.kind === "same" ? "var(--text-secondary)" : undefined,
              }}
            >
              {l.kind === "add" ? "+ " : l.kind === "del" ? "- " : "  "}
              {l.text}
            </div>
          ))}
        </pre>
      )}
    </div>
  );
}
