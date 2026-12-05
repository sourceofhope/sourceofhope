import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ListingTemplate } from "@/components/layout/templates";
import { ProgramFeature } from "@/features/programs/program-feature";
import type { AppLocale } from "@/i18n/locales";
import { localeAlternates } from "@/i18n/metadata";
import { getPrograms } from "@/lib/content/loaders";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Programs");
  const locale = (await getLocale()) as AppLocale;
  return { title: t("indexTitle"), description: t("indexMetaDescription"), alternates: localeAlternates("/programs", locale) };
}

/* Programs index (spec §10.2, design review 2026-12-01): an intro, then each program in detail. */
export default async function ProgramsPage() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("Programs");
  const programs = await getPrograms(locale);
  return (
    <ListingTemplate header={{ title: t("indexTitle"), lead: t("indexLead") }}>
      <ul className="m-0 flex list-none flex-col gap-section p-0">
        {programs.map((program, index) => (
          <ProgramFeature key={program.key} program={program} flip={index % 2 === 1} />
        ))}
      </ul>
    </ListingTemplate>
  );
}
