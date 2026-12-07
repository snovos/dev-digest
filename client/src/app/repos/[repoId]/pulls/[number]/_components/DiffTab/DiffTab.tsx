"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, Skeleton } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type FindingCardSlot, type FindingMarkerStrings } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews, useFindingAction } from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import { buildFindingMarkers, summarizeFindings } from "@/lib/diff-findings";
import { groupFilesByRole, startsExpanded, type FileRole } from "@/lib/file-role";
import type { PrFile } from "@devdigest/shared";
import { FindingCard } from "../FindingCard/FindingCard";
import { RoleGroupHeader } from "./RoleGroupHeader";

type DiffOrder = "smart" | "original";

/** A section's last expand/collapse-all choice; `v` bumps on each click to remount its cards. */
type ExpandAllChoice = { open: boolean; v: number };

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  /** For the inline finding card's GitHub file link. */
  repoFullName?: string | null;
  headSha?: string | null;
}

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha }: DiffTabProps) {
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);
  const t = useTranslations("prReview");
  const reviews = usePrReviews(prId);
  const [order, setOrder] = React.useState<DiffOrder>("smart");
  const [showFindings, setShowFindings] = React.useState(true);
  const [collapsedRoles, setCollapsedRoles] = React.useState<Set<FileRole>>(() => new Set());
  const [expandAll, setExpandAll] = React.useState<Partial<Record<FileRole, ExpandAllChoice>>>({});
  const [openFindingIds, setOpenFindingIds] = React.useState<Set<string>>(() => new Set());
  const action = useFindingAction();

  const markers = React.useMemo(
    () => buildFindingMarkers((reviews.data ?? []).flatMap((r) => r.findings)),
    [reviews.data],
  );
  const hasMarkers = files.some((f) => (markers.get(f.path)?.count ?? 0) > 0);
  const groups = React.useMemo(() => groupFilesByRole(files), [files]);
  const totals = React.useMemo(
    () => ({
      files: files.length,
      additions: files.reduce((n, f) => n + (f.additions ?? 0), 0),
      deletions: files.reduce((n, f) => n + (f.deletions ?? 0), 0),
    }),
    [files],
  );
  const defaultOpenFor = (f: PrFile) => startsExpanded(f.path, markers.get(f.path)?.count ?? 0);
  const findingStrings: FindingMarkerStrings = {
    chip: (count, severity) => t("smartDiff.fileFindings", { count, severity }),
    line: (severity, title) => t("smartDiff.lineFinding", { severity, title }),
    severity: {
      CRITICAL: t("smartDiff.severity.critical"),
      WARNING: t("smartDiff.severity.warning"),
      SUGGESTION: t("smartDiff.severity.suggestion"),
    },
  };

  const findingsOn = showFindings && hasMarkers;

  const toggleFinding = (id: string) =>
    setOpenFindingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const findingCards: FindingCardSlot = {
    openIds: openFindingIds,
    onToggle: toggleFinding,
    render: (f) => (
      <FindingCard
        f={f}
        defaultExpanded
        onCollapse={() => toggleFinding(f.id)}
        pending={action.isPending}
        repoFullName={repoFullName}
        headSha={headSha}
        onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: prId ?? undefined })}
      />
    ),
  };
  const toggleSection = (role: FileRole) =>
    setCollapsedRoles((prev) => {
      const next = new Set(prev);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  const toggleAllFiles = (role: FileRole) =>
    setExpandAll((prev) => ({
      ...prev,
      [role]: { open: !(prev[role]?.open ?? false), v: (prev[role]?.v ?? 0) + 1 },
    }));

  const commentCount = comments?.length ?? 0;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };
  const viewerProps = {
    commenting,
    markers,
    showFindings: findingsOn,
    findingStrings,
    findingCards,
  };

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {commentCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {showComments ? "Hide comments" : "Show comments"} ({commentCount})
              </Button>
            )}
         
            <div role="group" aria-label={t("smartDiff.orderLabel")} style={{ display: "inline-flex", gap: 2 }}>
              <Button kind="tertiary" size="sm" active={order === "smart"} aria-pressed={order === "smart"} onClick={() => setOrder("smart")}>
                {t("smartDiff.smartOrder")}
              </Button>
              <Button
                kind="tertiary"
                size="sm"
                active={order === "original"}
                aria-pressed={order === "original"}
                onClick={() => setOrder("original")}
              >
                {t("smartDiff.originalOrder")}
              </Button>
            </div>
               {hasMarkers && (
              <Button
                kind="ghost"
                size="sm"
                icon={showFindings ? "EyeOff" : "Eye"}
                onClick={() => {
                  setShowFindings((v) => !v);
                  setOpenFindingIds(new Set()); // Hide closes every card; Show brings none back
                }}
              >
                {showFindings ? t("smartDiff.hideFindings") : t("smartDiff.showFindings")}
              </Button>
            )}
          </div>
        }
      >
        Files changed · {filesCount} files
      </SectionLabel>
      {reviews.isLoading ? (
        // Wait for findings so the initial expansion already accounts for them.
        <Skeleton height={160} style={{ borderRadius: 7 }} />
      ) : order === "original" || files.length === 0 ? (
        <DiffViewer files={files} {...viewerProps} defaultOpenFor={defaultOpenFor} />
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                letterSpacing: "0.07em",
                textTransform: "uppercase",
                color: "var(--text-muted)",
              }}
            >
              {t("smartDiff.reviewerOrdered")}
            </span>
            <span className="tnum" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("smartDiff.totals", totals)}
            </span>
          </div>
          {groups.map((g) => {
            const expanded = !collapsedRoles.has(g.role);
            const choice = expandAll[g.role];
            return (
              <div key={g.role}>
                <RoleGroupHeader
                  role={g.role}
                  count={g.files.length}
                  expanded={expanded}
                  onToggle={() => toggleSection(g.role)}
                  findings={findingsOn ? summarizeFindings(g.files.map((f) => markers.get(f.path))) : null}
                  allOpen={choice?.open ?? false}
                  onToggleAll={() => toggleAllFiles(g.role)}
                />
                {expanded && (
                  <DiffViewer
                    files={g.files}
                    {...viewerProps}
                    resetKey={choice?.v}
                    defaultOpenFor={(f) => choice?.open ?? defaultOpenFor(f)}
                  />
                )}
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
