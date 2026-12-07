/* CodeLine — one rendered diff line: gutter number, +/- sign, text, plus the
   hover "+" affordance, any anchored comment threads, and an inline composer.
   An optional finding marker adds a severity bar and row tint; findings anchored
   on this line add right-edge icon buttons that open their cards below the row
   (rendered through the caller's `findingCards` slot). */
"use client";

import React from "react";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { FindingSeverity } from "../../../lib/diff-findings";
import { commentTargetFor, type CommentThread, type DiffCommentApi, cs } from "../comments";
import { type Line } from "../helpers";
import { s, lineRowFor, lineSignFor, markerRowFor, lineFindingBtnFor } from "../styles";
import type { FindingCardSlot } from "../FileCard/FileCard";
import { CommentThreadView } from "../CommentThreadView";
import { InlineComposer } from "../InlineComposer";

export function CodeLine({
  ln,
  path,
  threads,
  commenting,
  marker,
  lineFindings,
  findingCards,
}: {
  ln: Line;
  path: string;
  threads: CommentThread[];
  commenting?: DiffCommentApi;
  /** Finding marker for this line (bar and tint), or null. */
  marker?: { severity: FindingSeverity } | null;
  /** Findings anchored on this line (most severe first), each with its accessible name. */
  lineFindings?: { finding: FindingRecord; label: string }[];
  /** Open state and renderer for inline finding cards. */
  findingCards?: FindingCardSlot;
}) {
  const [hover, setHover] = React.useState(false);
  const [composing, setComposing] = React.useState(false);

  if (ln.kind === "hunk") {
    return (
      <div className="mono" style={s.hunk}>
        {ln.text}
      </div>
    );
  }

  const sign = ln.kind === "add" ? "+" : ln.kind === "del" ? "−" : "";
  const target = commenting?.canComment ? commentTargetFor(ln) : null;
  const showAdd = hover && !!target && !composing;

  return (
    <div
      style={cs.rowWrap}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div
        style={marker ? { ...lineRowFor(ln.kind), ...markerRowFor(marker.severity) } : lineRowFor(ln.kind)}
        data-finding={marker ? marker.severity : undefined}
      >
        <span className="mono tnum" style={{ ...s.lineNo, position: "relative" }}>
          {showAdd && target && (
            <button
              type="button"
              title="Add a comment on this line"
              aria-label="Add a comment on this line"
              onClick={() => setComposing(true)}
              style={cs.addBtn}
            >
              +
            </button>
          )}
          {ln.newNo ?? ln.oldNo ?? ""}
        </span>
        <span className="mono" style={lineSignFor(ln.kind)}>
          {sign}
        </span>
        <span className="mono" style={s.lineText}>
          {ln.text || " "}
        </span>
        {findingCards && lineFindings && lineFindings.length > 0 && (
          <span style={s.lineFindings}>
            {lineFindings.map(({ finding, label }) => (
              <LineFindingButton
                key={finding.id}
                severity={finding.severity}
                label={label}
                open={findingCards.openIds.has(finding.id)}
                onClick={() => findingCards.onToggle(finding.id)}
              />
            ))}
          </span>
        )}
      </div>

      {findingCards &&
        lineFindings?.map(({ finding }) =>
          findingCards.openIds.has(finding.id) ? (
            <div key={finding.id} style={s.inlineFindingCard}>
              {findingCards.render(finding)}
            </div>
          ) : null,
        )}

      {commenting &&
        commenting.showComments &&
        threads.map((th) => (
          <CommentThreadView key={th.rootId} thread={th} commenting={commenting} path={path} />
        ))}

      {commenting && composing && target && (
        <InlineComposer
          commenting={commenting}
          path={path}
          line={target.line}
          side={target.side}
          onClose={() => setComposing(false)}
        />
      )}
    </div>
  );
}

function LineFindingButton({
  severity,
  label,
  open,
  onClick,
}: {
  severity: FindingSeverity;
  label: string;
  open: boolean;
  onClick: () => void;
}) {
  const I = Icon[SEV[severity].icon];
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onClick}
      style={lineFindingBtnFor(severity, open)}
    >
      <I size={13} />
    </button>
  );
}
