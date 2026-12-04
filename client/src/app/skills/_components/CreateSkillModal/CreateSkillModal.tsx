"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, SelectInput, Textarea, TextInput } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";
import { useCreateSkill } from "@/lib/hooks/skills";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { SKILL_NAME_PATTERN, SKILL_TYPES } from "./constants";

/** Create-from-scratch: creating publishes v1 immediately (so the skill can be linked). */
export function CreateSkillModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations("skills");
  const toast = useToast();
  const router = useRouter();
  const create = useCreateSkill();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState<SkillType>("custom");
  const [body, setBody] = React.useState("");
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);

  const submit = async () => {
    const cleanName = name.trim();
    if (!SKILL_NAME_PATTERN.test(cleanName)) {
      setNameError(t("create.nameInvalid"));
      return;
    }
    if (!description.trim() || !body.trim()) {
      setFormError(t("create.required"));
      return;
    }
    setNameError(null);
    setFormError(null);
    try {
      const skill = await create.mutateAsync({ name: cleanName, description: description.trim(), type, body });
      toast.success(t("create.created", { name: skill.name }));
      onClose();
      router.push(`/skills?skill=${skill.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "conflict") setNameError(t("errors.conflict"));
      else setFormError(err instanceof ApiError ? err.message : t("errors.generic"));
    }
  };

  return (
    <Modal
      width={680}
      title={t("create.title")}
      subtitle={t("create.subtitle")}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {t("create.cancel")}
          </Button>
          <Button kind="primary" icon="Plus" onClick={submit} disabled={create.isPending}>
            {create.isPending ? t("create.creating") : t("create.create")}
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: 24 }}>
        <FormField label={t("create.nameLabel")} required hint={nameError ?? t("editor.nameHint")}>
          <TextInput value={name} onChange={setName} placeholder={t("create.namePlaceholder")} mono />
        </FormField>
        <FormField label={t("create.descriptionLabel")} required>
          <TextInput value={description} onChange={setDescription} placeholder={t("create.descriptionPlaceholder")} />
        </FormField>
        <FormField label={t("create.typeLabel")}>
          <SelectInput
            value={type}
            onChange={(v) => setType(v as SkillType)}
            options={SKILL_TYPES.map((k) => ({ value: k, label: t(`type.${k}`) }))}
          />
        </FormField>
        <FormField label={t("create.bodyLabel")} required>
          <Textarea value={body} onChange={setBody} rows={10} mono placeholder={t("create.bodyPlaceholder")} />
        </FormField>
        {formError && <div style={{ color: "var(--crit)", fontSize: 12.5 }}>{formError}</div>}
      </div>
    </Modal>
  );
}
