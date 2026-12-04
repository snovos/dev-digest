/* /skills — Skills library: searchable cards, published preview, create/import. */
"use client";

import React, { Suspense } from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "../../components/app-shell";
import { SkillsLibraryView } from "./_components/SkillsLibraryView/SkillsLibraryView";

export default function SkillsPage() {
  const t = useTranslations("skills");
  return (
    <AppShell crumb={[{ label: t("page.crumbLab") }, { label: t("page.crumbSkills") }]}>
      {/* useSearchParams (selected skill) needs a Suspense boundary on a static route. */}
      <Suspense fallback={null}>
        <SkillsLibraryView />
      </Suspense>
    </AppShell>
  );
}
