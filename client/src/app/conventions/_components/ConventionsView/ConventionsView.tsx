"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { ConventionStatus } from "@devdigest/shared";
import { useActiveRepo } from "@/lib/repo-context";
import {
  useConventions,
  useDeselectAllConventions,
  useScanConventions,
  useUpdateConvention,
} from "@/lib/hooks/conventions";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { ConventionCard } from "../ConventionCard/ConventionCard";
import { CreateSkillFromConventionsDialog } from "../CreateSkillFromConventionsDialog/CreateSkillFromConventionsDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";

/** Conventions page body: header + scan, toolbar, convention cards, create-skill dialog. */
export function ConventionsView() {
  const t = useTranslations("conventions");
  const format = useFormatter();
  const toast = useToast();
  const { repoId, activeRepo } = useActiveRepo();
  const list = useConventions(repoId);
  const scan = useScanConventions(repoId);
  const update = useUpdateConvention(repoId);
  const deselect = useDeselectAllConventions(repoId);
  const [creating, setCreating] = React.useState(false);
  const [confirmingRescan, setConfirmingRescan] = React.useState(false);

  if (!repoId || !activeRepo) {
    return (
      <div style={{ padding: 48 }}>
        <EmptyState icon="ListChecks" title={t("page.noRepo.title")} body={t("page.noRepo.body")} />
      </div>
    );
  }

  const data = list.data;
  const decided = (data?.conventions ?? []).some((c) => c.status !== "pending");
  const scanned = data?.last_scan_at != null;

  const doScan = async () => {
    try {
      const res = await scan.mutateAsync();
      toast.success(t("page.scanDone", { saved: res.saved, dropped: res.dropped }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("page.scanFailed"));
    }
  };

  // A re-scan deletes every convention; ask first when any has been accepted or rejected.
  const runScan = () => {
    if (decided) setConfirmingRescan(true);
    else void doScan();
  };

  const setStatus = (id: string, status: ConventionStatus) =>
    update.mutate({ id, patch: { status } }, { onError: () => toast.error(t("card.updateFailed")) });

  const setRule = async (id: string, rule: string) => {
    try {
      await update.mutateAsync({ id, patch: { rule } });
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError && err.code === "conflict" ? t("card.rejectedNoEdit") : t("card.updateFailed"));
      return false;
    }
  };

  // Before the first scan the page is only the empty state (design mock), no header.
  if (data && !scanned) {
    return (
      <div style={{ paddingTop: 60 }}>
        <EmptyState
          icon="ListChecks"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={t("page.empty.cta")}
          onCta={runScan}
          ctaLoading={scan.isPending}
        />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "32px 32px 48px", display: "flex", flexDirection: "column", gap: 20 }}>
      <header style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>
            {t("page.headingPrefix")}{" "}
            <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-text, var(--accent))" }}>{activeRepo.name}</span>
          </h1>
          <div style={{ color: "var(--text-secondary)", marginTop: 6 }}>
            {scanned && data?.sampled_files != null
              ? t("page.subtitle", {
                  count: data.sampled_files,
                  when: format.relativeTime(new Date(data.last_scan_at!)),
                })
              : t("page.subtitleNever")}
          </div>
        </div>
        {scanned && (
          <Button kind="secondary" icon="RefreshCw" onClick={runScan} loading={scan.isPending} disabled={scan.isPending}>
            {scan.isPending ? t("page.scanning") : t("page.rescan")}
          </Button>
        )}
      </header>

      {list.isLoading && <Skeleton height={180} />}
      {list.isError && (
        <ErrorState
          title={t("page.loadError")}
          body={list.error instanceof ApiError ? list.error.message : undefined}
          onRetry={() => list.refetch()}
        />
      )}

      {data && scanned && data.total === 0 && (
        <EmptyState icon="ListChecks" title={t("page.noneSaved.title")} body={t("page.noneSaved.body")} />
      )}

      {data && data.total > 0 && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Button
              kind="secondary"
              icon="X"
              onClick={() => deselect.mutate(undefined, { onError: () => toast.error(t("card.updateFailed")) })}
              disabled={data.accepted === 0 || deselect.isPending}
            >
              {t("page.deselectAll")}
            </Button>
            <span style={{ color: "var(--text-muted)" }}>
              {t("page.acceptedCount", { accepted: data.accepted, total: data.total })}
            </span>
            <div style={{ marginLeft: "auto" }}>
              <Button kind="primary" icon="Sparkles" onClick={() => setCreating(true)} disabled={data.accepted === 0}>
                {t("page.createSkill")}
              </Button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {data.conventions.map((c) => (
              <ConventionCard
                key={c.id}
                convention={c}
                repoFullName={activeRepo.full_name}
                busy={update.isPending && update.variables?.id === c.id}
                onStatus={(status) => setStatus(c.id, status)}
                onRule={(rule) => setRule(c.id, rule)}
                onCopied={() => toast.success(t("card.copied"))}
              />
            ))}
          </div>
        </>
      )}

      {creating && (
        <CreateSkillFromConventionsDialog repoId={repoId} repoName={activeRepo.name} onClose={() => setCreating(false)} />
      )}
      {confirmingRescan && (
        <ConfirmDialog
          title={t("page.rescanConfirmTitle")}
          body={t("page.rescanConfirm")}
          confirmLabel={t("page.rescan")}
          cancelLabel={t("page.cancel")}
          icon="RefreshCw"
          onClose={() => setConfirmingRescan(false)}
          onConfirm={() => {
            setConfirmingRescan(false);
            void doScan();
          }}
        />
      )}
    </div>
  );
}
