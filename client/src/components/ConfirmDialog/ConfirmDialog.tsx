"use client";

import React from "react";
import { Button, Modal } from "@devdigest/ui";
import type { IconName } from "@devdigest/ui";

/**
 * In-app replacement for window.confirm: a titled dialog with Cancel and a
 * confirm button. Use `tone="danger"` for actions that delete data.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  tone = "danger",
  icon,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  tone?: "danger" | "primary";
  icon?: IconName;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      width={520}
      title={title}
      onClose={onClose}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <Button kind="ghost" onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button kind={tone} icon={icon} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div style={{ fontSize: 13.5, color: "var(--text-secondary)", padding: 24, lineHeight: 1.5 }}>{body}</div>
    </Modal>
  );
}
