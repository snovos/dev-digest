"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, Dropdown, EmptyState, ErrorState, Markdown, Skeleton, TextInput } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { useSkill, useSkills, useSkillUsage, useUpdateSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { CreateSkillModal } from "../CreateSkillModal/CreateSkillModal";
import { ImportSkillsDialog } from "../ImportSkillsDialog/ImportSkillsDialog";
import { DeleteSkillDialog } from "../DeleteSkillDialog/DeleteSkillDialog";
import { SkillDetailView, type DetailTab } from "@/app/skills/[id]/_components/SkillDetailView/SkillDetailView";
import { SkillCard } from "./_components/SkillCard";
import { matchesSkill } from "./helpers";

/** Skills library: searchable cards on the left, the published preview on the right. */
export function SkillsLibraryView() {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const { data: skills, isLoading, isError, error, refetch } = useSkills();
  const update = useUpdateSkill();
  const usage = useSkillUsage();
  const [deleting, setDeleting] = React.useState<Skill | null>(null);
  const [query, setQuery] = React.useState("");
  const search = useSearchParams();
  const urlSkill = search.get("skill");
  // The selected skill lives in ?skill= so a created or linked skill opens here, in the split view.
  const [selectedId, setSelectedIdState] = React.useState<string | null>(urlSkill);
  React.useEffect(() => {
    setSelectedIdState(urlSkill);
  }, [urlSkill]);
  const [creating, setCreating] = React.useState(false);
  const [importing, setImporting] = React.useState(false);

  const visible = (skills ?? []).filter((s) => matchesSkill(s, query));
  const detail = useSkill(selectedId);
  const [tab, setTab] = React.useState<DetailTab>("config");
  const setSelectedId = (id: string | null) => {
    setSelectedIdState(id);
    router.replace(id ? `/skills?skill=${id}` : "/skills");
  };
  const selectSkill = (id: string) => {
    setSelectedId(id);
    setTab("config");
  };

  const toggleEnabled = (skill: Skill, enabled: boolean) => {
    update.mutate(
      { id: skill.id, patch: { enabled } },
      { onError: (err) => toast.error(err instanceof ApiError ? err.message : t("errors.generic")) },
    );
  };

  return (
    <div style={{ display: "flex", height: "calc(100vh - 52px)" }}>
      {/* left: library */}
      <div
        style={{
          width: 360,
          flexShrink: 0,
          borderRight: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          background: "var(--bg-surface)",
        }}
      >
        <div style={{ padding: "16px 16px 12px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ fontSize: 18, fontWeight: 700, flex: 1 }}>{t("page.heading")}</h1>
            <Dropdown
              width={210}
              align="right"
              trigger={
                <Button kind="primary" size="sm" icon="Plus">
                  {t("page.addSkill")}
                </Button>
              }
              items={[
                { label: t("page.menu.fromFile"), icon: "Upload", onClick: () => setImporting(true) },
                { label: t("page.menu.fromScratch"), icon: "Edit", onClick: () => setCreating(true) },
              ]}
            />
          </div>
          <TextInput value={query} onChange={setQuery} placeholder={t("page.searchPlaceholder")} />
        </div>

        <div style={{ flex: 1, overflow: "auto", padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          {isLoading && <Skeleton height={96} />}
          {isError && (
            <ErrorState
              title={t("page.loadError")}
              body={error instanceof ApiError ? error.message : undefined}
              onRetry={() => refetch()}
            />
          )}
          {!isLoading && !isError && (skills ?? []).length === 0 && (
            <EmptyState
              icon="Layers"
              title={t("page.empty.title")}
              body={t("page.empty.body")}
              cta={t("page.empty.cta")}
              onCta={() => setCreating(true)}
            />
          )}
          {!isLoading && !isError && (skills ?? []).length > 0 && visible.length === 0 && (
            <EmptyState title={t("page.noMatch.title")} body={t("page.noMatch.body")} />
          )}
          {visible.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              active={skill.id === selectedId}
              usage={(usage.data ?? []).find((u) => u.id === skill.id)}
              onSelect={() => selectSkill(skill.id)}
              onToggle={(on) => toggleEnabled(skill, on)}
              onDelete={() => setDeleting(skill)}
            />
          ))}
        </div>
      </div>

      {/* right: the selected skill, with the same tabs as the skill page */}
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {!detail.data ? (
          <EmptyState icon="Layers" title={t("page.selectPrompt.title")} body={t("page.selectPrompt.body")} />
        ) : (
          <SkillDetailView
            key={detail.data.id}
            skill={detail.data}
            tab={tab}
            onTab={setTab}
            onDeleted={() => setSelectedId(null)}
          />
        )}
      </div>

      {creating && <CreateSkillModal onClose={() => setCreating(false)} />}
      {importing && <ImportSkillsDialog onClose={() => setImporting(false)} />}
      {deleting && (
        <DeleteSkillDialog
          skill={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            if (selectedId === deleting.id) setSelectedId(null);
          }}
        />
      )}
    </div>
  );
}

