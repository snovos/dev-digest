/* DiffViewer — basic GitHub-style unified diff viewer. Renders real PrFile.patch
   (unified-diff text from the F1 API) as a list of collapsible FileCards.
   Optional inline comments (Files changed tab): hover a line → "+" → comment,
   posted live to GitHub; existing GitHub review comments render inline. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrFile } from "@/lib/types";
import type { FindingMarkers } from "@/lib/diff-findings";
import { type DiffCommentApi } from "../comments";
import { s } from "../styles";
import { FileCard, type FindingCardSlot, type FindingMarkerStrings } from "../FileCard/FileCard";

export function DiffViewer({
  files,
  commenting,
  markers,
  showFindings,
  findingStrings,
  defaultOpenFor,
  findingCards,
  resetKey,
}: {
  files: PrFile[];
  commenting?: DiffCommentApi;
  /** Finding markers by file path (Files changed tab). */
  markers?: FindingMarkers;
  /** When true (and markers + strings are given), files show the findings dot and line markers. */
  showFindings?: boolean;
  findingStrings?: FindingMarkerStrings;
  /** Initial open state per file; undefined falls back to the size rule. */
  defaultOpenFor?: (file: PrFile) => boolean | undefined;
  /** Inline finding cards opened from line icons (only while findings are shown). */
  findingCards?: FindingCardSlot;
  /** Changing it remounts every file card, so `defaultOpenFor` applies again (expand/collapse all). */
  resetKey?: string | number;
}) {
  const t = useTranslations("shell");
  if (!files || files.length === 0) {
    return <div style={s.empty}>{t("diffViewer.noChangedFiles")}</div>;
  }
  return (
    <div style={s.list}>
      {files.map((f) => (
        <FileCard
          key={`${resetKey ?? ""}:${f.path}`}
          file={f}
          commenting={commenting}
          defaultOpen={defaultOpenFor?.(f)}
          findings={showFindings ? markers?.get(f.path) : undefined}
          findingStrings={showFindings ? findingStrings : undefined}
          findingCards={showFindings ? findingCards : undefined}
        />
      ))}
    </div>
  );
}
