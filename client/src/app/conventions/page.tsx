/* /conventions — scan the active repo for house rules, decide on each, build one skill. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "../../components/app-shell";
import { ConventionsView } from "./_components/ConventionsView/ConventionsView";

export default function ConventionsPage() {
  const t = useTranslations("conventions");
  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbConventions") }]}>
      <ConventionsView />
    </AppShell>
  );
}
