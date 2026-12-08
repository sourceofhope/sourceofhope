import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ListingTemplate } from "@/components/layout/templates";
import { PAGE_IMAGES } from "@/content/page-images";
import { PROGRAM_INDEX_ORDER } from "@/content/programs";
import { ProgramPanel } from "@/features/programs/program-panel";
import { ProgramStack } from "@/features/programs/program-stack";
import type { AppLocale } from "@/i18n/locales";
import { localeAlternates } from "@/i18n/metadata";
import { getPrograms } from "@/lib/content/loaders";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Programs");
  const locale = (await getLocale()) as AppLocale;
  return { title: t("indexTitle"), description: t("indexMetaDescription"), alternates: localeAlternates("/programs", locale) };
}

/* Programs index (spec §10.2; design review 2026-12-05): the stacked scroll cards. */
export default async function ProgramsPage() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("Programs");
  const all = await getPrograms(locale);
  const programs = PROGRAM_INDEX_ORDER.map((key) => all.find((p) => p.key === key)!);
  return (
    <ListingTemplate header={{ title: t("indexTitle"), lead: t("indexLead"), image: PAGE_IMAGES.family }} bleed>
      <div className="bg-surface-muted pb-section-sm lg:pb-0">
        <ProgramStack>
          {programs.map((program, index) => (
            <ProgramPanel key={program.key} program={program} side={index % 2 === 0 ? "start" : "end"} />
          ))}
        </ProgramStack>
      </div>
    </ListingTemplate>
  );
}
