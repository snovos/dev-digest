/* /skills/:id — one skill: Config (draft editor + publish), Preview, Versions. Tab state in ?tab=. */
"use client";

import React from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "../../../components/app-shell";
import { useSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { SkillDetailView, DETAIL_TABS, type DetailTab } from "./_components/SkillDetailView/SkillDetailView";

export default function SkillDetailPage() {
  const t = useTranslations("skills");
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const id = params.id;

  const { data: skill, isLoading, isError, error, refetch } = useSkill(id);
  const requested = search.get("tab") ?? "";
  const tab: DetailTab = (DETAIL_TABS as readonly string[]).includes(requested) ? (requested as DetailTab) : "config";
  const setTab = (next: DetailTab) => {
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    router.replace(`/skills/${id}?${sp.toString()}`);
  };

  const crumb = [
    { label: t("page.crumbLab") },
    { label: t("page.crumbSkills"), href: "/skills" },
    { label: skill?.name ?? t("detail.crumbSkill") },
  ];

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <div style={{ padding: 28, display: "flex", flexDirection: "column", gap: 16 }}>
        <Skeleton height={24} width={240} />
        <Skeleton height={200} />
      </div>
    );
  } else if (isError) {
    const notFound = error instanceof ApiError && error.status === 404;
    body = notFound ? (
      <EmptyState title={t("detail.notFound.title")} body={t("detail.notFound.body")} />
    ) : (
      <ErrorState
        fullScreen
        title={t("detail.loadError")}
        body={error instanceof ApiError ? error.message : undefined}
        onRetry={() => refetch()}
      />
    );
  } else if (skill) {
    body = <SkillDetailView skill={skill} tab={tab} onTab={setTab} />;
  }

  return (
    <AppShell crumb={crumb}>
      <div style={{ height: "calc(100vh - 52px)", display: "flex", flexDirection: "column", minHeight: 0 }}>{body}</div>
    </AppShell>
  );
}
