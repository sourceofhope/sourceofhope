import type { ReactNode } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Section, SectionHeading } from "@/components/layout/section";
import { Container } from "@/components/layout/container";
import { ListingTemplate } from "@/components/layout/templates";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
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

const bold = (chunks: ReactNode) => <strong className="font-semibold text-ink">{chunks}</strong>;
const contact = (chunks: ReactNode) => <TextLink href="/contact">{chunks}</TextLink>;

function Guideline({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-5 md:p-6">
      <Heading level={3} size="xl">
        {title}
      </Heading>
      <div className="flex flex-col gap-3 text-ink-soft">{children}</div>
    </li>
  );
}

/*
 * Programs index (spec §10.2; design reviews 2026-12-05, 2026-12-12): the
 * original site's intro, the stacked scroll cards, and the serving
 * guidelines the original page closed with.
 */
export default async function ProgramsPage() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("Programs");
  const g = await getTranslations("Programs.guidelines");
  const all = await getPrograms(locale);
  const programs = PROGRAM_INDEX_ORDER.map((key) => all.find((p) => p.key === key)!);
  const list = (key: "expected" | "bring") => (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
      {(g.raw(`${key}.items`) as string[]).map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );

  return (
    <ListingTemplate header={{ title: t("indexTitle"), lead: t("indexLead"), image: PAGE_IMAGES.family }} bleed>
      <Section title={t("intro.title")} eyebrow={t("intro.eyebrow")}>
        <div className="flex max-w-prose flex-col gap-4 text-lg text-ink-soft">
          <p className="m-0">{t.rich("intro.p1", { b: bold })}</p>
          <p className="m-0">{t.rich("intro.p2", { b: bold })}</p>
          <blockquote className="m-0 border-l-4 border-action py-1 pl-5 text-xl font-semibold text-balance text-ink">“{t("intro.quote")}”</blockquote>
          <p className="m-0">{t.rich("intro.p3", { b: bold })}</p>
          <p className="m-0">{t.rich("intro.p4", { b: bold })}</p>
        </div>
      </Section>

      <section aria-labelledby="programs-list" className="bg-surface-muted pt-section pb-section-sm lg:pb-0">
        <Container>
          <SectionHeading id="programs-list" title={t("list.title")} eyebrow={t("list.eyebrow")} />
        </Container>
        <ProgramStack>
          {programs.map((program, index) => (
            <ProgramPanel key={program.key} program={program} side={index % 2 === 0 ? "start" : "end"} />
          ))}
        </ProgramStack>
      </section>

      <Section title={g("title")}>
        <ul className="m-0 grid list-none gap-5 p-0 md:grid-cols-2">
          <Guideline title={g("who.title")}>
            <p className="m-0">{g("who.p1")}</p>
            <p className="m-0">{g.rich("who.p2", { link: contact })}</p>
          </Guideline>
          <Guideline title={g("expected.title")}>
            <p className="m-0">{g("expected.lead")}</p>
            {list("expected")}
            <p className="m-0">{g("expected.after")}</p>
          </Guideline>
          <Guideline title={g("bring.title")}>
            <p className="m-0">{g("bring.lead")}</p>
            {list("bring")}
            <p className="m-0">{g("bring.after")}</p>
          </Guideline>
          <Guideline title={g("signup.title")}>
            <p className="m-0">{g("signup.p1")}</p>
            <p className="m-0">{g.rich("signup.p2", { link: contact })}</p>
          </Guideline>
          <Guideline title={g("group.title")}>
            <p className="m-0">{g("group.p1")}</p>
            <p className="m-0">{g.rich("group.p2", { link: contact })}</p>
          </Guideline>
        </ul>
      </Section>
    </ListingTemplate>
  );
}
