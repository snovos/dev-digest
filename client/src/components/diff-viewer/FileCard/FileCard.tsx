/* FileCard — one collapsible file in the diff: header (path, optional findings
   chip, +/- stat, comment count) and, when open, its parsed lines (with optional
   finding markers, line icons and inline finding cards) plus any outdated comments. */
"use client";

import React, { type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import {
  lineFindingsFor,
  lineMarkersFor,
  summarizeFindings,
  type FileFindingMarkers,
  type FindingSeverity,
} from "@/lib/diff-findings";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { parsePatch, type Line } from "../helpers";
import {
  buildThreads,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { s, chevronFor, findingChipFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

/** Strings for finding markers, supplied by the caller (the viewer is namespace-agnostic). */
export interface FindingMarkerStrings {
  /** Accessible label for the header chip. */
  chip(count: number, sevLabel: string): string;
  /** Accessible name of a line icon button. */
  line(sevLabel: string, title: string): string;
  severity: Record<FindingSeverity, string>;
}

/** Inline finding cards: which are open, how to toggle one, and how to render one.
    The caller owns the card, so this viewer never imports route code. */
export interface FindingCardSlot {
  openIds: ReadonlySet<string>;
  onToggle(id: string): void;
  render(f: FindingRecord): ReactNode;
}

/** New-side line number of a parsed line (only add/context lines have one). */
function newSideNo(ln: Line): number | undefined {
  return ln.kind === "add" || ln.kind === "ctx" ? ln.newNo : undefined;
}

export function FileCard({
  file,
  commenting,
  defaultOpen,
  findings,
  findingStrings,
  findingCards,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  /** Initial open state; when undefined the size rule applies. */
  defaultOpen?: boolean;
  /** This file's findings; when set (with strings) the dot and line markers render. */
  findings?: FileFindingMarkers;
  findingStrings?: FindingMarkerStrings;
  /** Inline finding cards; used only while findings are shown. */
  findingCards?: FindingCardSlot;
}) {
  const t = useTranslations("shell");
  const [open, setOpen] = React.useState(
    defaultOpen ?? (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);
  const showFindings = !!findingStrings && !!findings && findings.count > 0;
  const summary = showFindings ? summarizeFindings([findings]) : null;
  const { lineMarkers, lineFindings } = React.useMemo(() => {
    if (!showFindings) return { lineMarkers: null, lineFindings: null };
    const nos = lines.map(newSideNo);
    return { lineMarkers: lineMarkersFor(findings, nos), lineFindings: lineFindingsFor(findings, nos) };
  }, [showFindings, findings, lines]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, lines]);

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div style={s.fileCard}>
      <div onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={showFindings ? { ...s.filePath, flex: "0 1 auto" } : s.filePath}>
          {file.path}
        </span>
        {summary && (
          <>
            <FindingChip summary={summary} strings={findingStrings!} />
            <span style={s.headerSpacer} />
          </>
        )}
        <span className="mono tnum" style={s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
      {open && (
        <div style={s.fileBody}>
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => {
              const m = lineMarkers?.[i];
              const lf = lineFindings?.[i];
              return (
                <CodeLine
                  key={i}
                  ln={ln}
                  path={file.path}
                  threads={threadsForLine(ln, matched)}
                  commenting={commenting}
                  marker={m ?? null}
                  lineFindings={
                    lf && lf.length > 0
                      ? lf.map((f) => ({
                          finding: f,
                          label: findingStrings!.line(findingStrings!.severity[f.severity], f.title),
                        }))
                      : undefined
                  }
                  findingCards={showFindings ? findingCards : undefined}
                />
              );
            })
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
        </div>
      )}
    </div>
  );
}

function FindingChip({
  summary,
  strings,
}: {
  summary: { count: number; severity: FindingSeverity };
  strings: FindingMarkerStrings;
}) {
  const I = Icon[SEV[summary.severity].icon];
  return (
    <span
      role="img"
      aria-label={strings.chip(summary.count, strings.severity[summary.severity])}
      style={findingChipFor(summary.severity)}
    >
      <I size={12} />
      <span className="tnum">{summary.count}</span>
    </span>
  );
}
