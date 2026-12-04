/* AgentCard — model chip, skill count, usage footer (runs, accept, avg cost), enabled toggle. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Badge, Toggle } from "@devdigest/ui";
import type { Agent, AgentUsage } from "@devdigest/shared";
import { DeleteAgentDialog } from "@/components/DeleteAgentDialog/DeleteAgentDialog";
import { modelColor } from "./helpers";
import { s } from "./styles";

export function AgentCard({
  ag,
  active,
  usage,
  onClick,
  onToggle,
  onDeleted,
}: {
  ag: Agent;
  active?: boolean;
  usage?: AgentUsage;
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
  /** Called after this agent is deleted (e.g. leave its editor page). */
  onDeleted?: () => void;
}) {
  const t = useTranslations("agents");
  const [confirming, setConfirming] = React.useState(false);
  const color = modelColor(ag.model);
  return (
    <>
    <div onClick={onClick} style={s.card(!!active, ag.enabled)}>
      <div style={s.headerRow}>
        <div style={s.iconBox}>
          <Icon.Cpu size={15} />
        </div>
        <span style={s.name}>{ag.name}</span>
        {onToggle && (
          <div onClick={(e) => e.stopPropagation()}>
            <Toggle on={ag.enabled} onChange={onToggle} size={14} />
          </div>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setConfirming(true);
          }}
          title={t("delete.button")}
          aria-label={t("delete.button")}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--text-muted)",
            display: "inline-flex",
            padding: 4,
          }}
        >
          <Icon.Trash size={14} />
        </button>
      </div>
      <div style={s.description}>{ag.description || t("card.noDescription")}</div>
      <div style={s.metaRow}>
        <span className="mono" style={s.modelChip(color)}>
          {ag.model}
        </span>
        {usage && (
          <Badge color="var(--text-secondary)" icon="Sparkles">
            {t("card.skillCount", { count: usage.skill_count })}
          </Badge>
        )}
      </div>
      {usage && (
        <div style={s.footer}>
          <span>{t("card.runs", { count: usage.runs })}</span>
          <span style={{ color: usage.accept_rate == null ? undefined : "var(--ok)" }}>
            {usage.accept_rate == null ? "—" : t("card.accept", { value: pct(usage.accept_rate) })}
          </span>
          <span className="mono">{usage.avg_cost == null ? "—" : t("card.avgCost", { value: usd(usage.avg_cost) })}</span>
        </div>
      )}
    </div>
    {/* Rendered outside the card so clicks in the dialog don't open the agent. */}
    {confirming && (
      <DeleteAgentDialog agent={ag} onClose={() => setConfirming(false)} onDeleted={onDeleted} />
    )}
    </>
  );
}

function pct(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
