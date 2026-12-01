"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { useDeleteSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";

/** Confirm, then delete a skill. Links and versions go with it; past run traces keep their text. */
export function DeleteSkillDialog({
  skill,
  onClose,
  onDeleted,
}: {
  skill: { id: string; name: string; agent_count: number };
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const t = useTranslations("skills");
  const toast = useToast();
  const remove = useDeleteSkill();

  const confirm = async () => {
    try {
      await remove.mutateAsync(skill.id);
      toast.success(t("delete.deleted"));
      onClose();
      onDeleted?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("errors.generic"));
    }
  };

  return (
    <Modal
      width={520}
      title={t("delete.title", { name: skill.name })}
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
      <p style={{ fontSize: 13.5, color: "var(--text-secondary)", padding: 24, margin: 0 }}>
        {t("delete.body", { count: skill.agent_count })}
      </p>
    </Modal>
  );
}
