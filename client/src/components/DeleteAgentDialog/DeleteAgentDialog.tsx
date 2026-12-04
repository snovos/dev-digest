"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { useDeleteAgent } from "@/lib/hooks/agents";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";

/** Confirm, then delete an agent. Same pattern as DeleteSkillDialog. */
export function DeleteAgentDialog({
  agent,
  onClose,
  onDeleted,
}: {
  agent: { id: string; name: string };
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const t = useTranslations("agents");
  const toast = useToast();
  const remove = useDeleteAgent();

  const confirm = async () => {
    try {
      await remove.mutateAsync(agent.id);
      toast.success(t("delete.deleted", { name: agent.name }));
      onClose();
      onDeleted?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("delete.failed"));
    }
  };

  return (
    <Modal
      width={520}
      title={t("delete.title", { name: agent.name })}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("delete.cancel")}
          </Button>
          <Button kind="danger" icon="Trash" onClick={confirm} disabled={remove.isPending}>
            {t("delete.confirm")}
          </Button>
        </div>
      }
    >
      <p style={{ fontSize: 13.5, color: "var(--text-secondary)", padding: 24, margin: 0 }}>{t("delete.body")}</p>
    </Modal>
  );
}
