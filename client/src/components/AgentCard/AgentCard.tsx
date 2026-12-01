/* AgentCard — model chip, skill count, usage footer (runs, accept, avg cost), enabled toggle. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, Badge, Toggle } from "@devdigest/ui";
import type { Agent, AgentUsage } from "@devdigest/shared";
import { useDeleteAgent } from "@/lib/hooks/agents";
import { modelColor } from "./helpers";
import { s } from "./styles";

export function AgentCard({
  ag,
  active,
  usage,
  onClick,
  onToggle,
}: {
  ag: Agent;
  active?: boolean;
  usage?: AgentUsage;
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
}) {
  const t = useTranslations("agents");
  const del = useDeleteAgent();
  const color = modelColor(ag.model);
  return (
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
            if (window.confirm(`Delete agent "${ag.name}"? This cannot be undone.`)) del.mutate(ag.id);
          }}
          disabled={del.isPending}
          title="Delete agent"
          aria-label="Delete agent"
          style={{
            background: "none",
            border: "none",
            cursor: del.isPending ? "not-allowed" : "pointer",
            color: "var(--text-muted)",
            display: "inline-flex",
            padding: 4,
          }}
        >
          <Icon.Trash size={14} style={del.isPending ? { animation: "ddspin 1s linear infinite" } : undefined} />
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
  );
}

function pct(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

function usd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
