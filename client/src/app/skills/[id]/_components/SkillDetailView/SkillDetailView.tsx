"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, Markdown, Modal, Skeleton, Tabs, EmptyState } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkillVersions } from "@/lib/hooks/skills";
import { publishedBodyOf } from "@/app/skills/_components/SkillsLibraryView/helpers";
import { SkillEditor } from "../SkillEditor/SkillEditor";
import { SkillVersions } from "../SkillVersions/SkillVersions";
import { SkillStats } from "../SkillStats/SkillStats";
import { DeleteSkillDialog } from "../../../_components/DeleteSkillDialog/DeleteSkillDialog";

export const DETAIL_TABS = ["config", "preview", "stats", "versions"] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];

/** One skill: header with delete, then Config (editor), Preview (published text), Versions. */
export function SkillDetailView({
  skill,
  tab,
  onTab,
  onBack,
  onDeleted,
}: {
  skill: Skill;
  tab: DetailTab;
  onTab: (t: DetailTab) => void;
  /** Shown as "← All skills" when provided (skill page). Omitted in the library pane. */
  onBack?: () => void;
  /** Called after delete. Defaults to returning to the library. */
  onDeleted?: () => void;
}) {
  const t = useTranslations("skills");
  const router = useRouter();
  const versions = useSkillVersions(skill.id);
  const [confirming, setConfirming] = React.useState(false);

  const tabs = DETAIL_TABS.map((key) => ({ key, label: t(`detail.tabs.${key}`) }));

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 28px 0", flexShrink: 0 }}>
        {onBack && (
          <Button kind="ghost" size="sm" onClick={onBack}>
            {t("detail.back")}
          </Button>
        )}
        <h1 style={{ fontSize: 18, fontWeight: 700, fontFamily: "var(--font-mono)" }}>{skill.name}</h1>
        <Badge mono>{t(`type.${skill.type}`)}</Badge>
        <Badge mono>{t("detail.versionBadge", { version: skill.version })}</Badge>
        {skill.has_draft && <Badge color="var(--warn)">{t("detail.unpublishedBadge")}</Badge>}
        <div style={{ marginLeft: "auto" }}>
          <Button kind="danger" size="sm" icon="Trash" onClick={() => setConfirming(true)}>
            {t("detail.delete")}
          </Button>
        </div>
      </div>
      <Tabs tabs={tabs} value={tab} onChange={(k) => onTab(k as DetailTab)} pad="0 28px" />
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "20px 28px" }}>
        {tab === "config" && <SkillEditor skill={skill} />}
        {tab === "preview" &&
          (versions.isLoading ? (
            <Skeleton height={160} />
          ) : publishedBodyOf(skill, versions.data) === undefined ? (
            <EmptyState title={t("versions.empty")} />
          ) : (
            <div style={{ maxWidth: 860 }}>
              <div style={{ fontWeight: 600 }}>{t("detail.previewTitle")}</div>
              <div style={{ color: "var(--text-muted)", fontSize: 12.5, marginBottom: 12 }}>{t("page.preview.subtitle")}</div>
              <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 20 }}>
                <Markdown>{publishedBodyOf(skill, versions.data) ?? ""}</Markdown>
              </div>
            </div>
          ))}
        {tab === "stats" && <SkillStats skillId={skill.id} />}
        {tab === "versions" && <SkillVersions skill={skill} />}
      </div>

      {confirming && (
        <DeleteSkillDialog
          skill={skill}
          onClose={() => setConfirming(false)}
          onDeleted={onDeleted ?? (() => router.push("/skills"))}
        />
      )}
    </div>
  );
}
