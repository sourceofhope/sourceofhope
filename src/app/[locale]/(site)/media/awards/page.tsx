import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { StarIcon } from "@heroicons/react/20/solid";
import { Section } from "@/components/layout/section";
import { ContentTemplate } from "@/components/layout/templates";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import { AWARD_PHOTOS, AWARDS } from "@/content/awards";
import { AwardPhotoCard } from "@/features/awards/award-photo-card";
import type { AppLocale } from "@/i18n/locales";
import { localeAlternates } from "@/i18n/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("About");
  const locale = (await getLocale()) as AppLocale;
  return { title: t("awardsTitle"), description: t("awardsMeta"), alternates: localeAlternates("/media/awards", locale) };
}

/* Awards & Recognition (spec §10.7; design reviews 2026-12-05, 2026-12-12): the original intro, photo cards and a wide timeline. */
export default async function AwardsPage() {
  const t = await getTranslations("About");
  const years = [...new Set(AWARDS.map((a) => a.year))];
  // An award with a second photo shows both, side by side.
  const tiles = AWARD_PHOTOS.flatMap(({ back, ...front }) => (back ? [front, { ...back, caption: back.caption ?? front.caption }] : [front]));
  return (
    <ContentTemplate header={{ title: t("awardsTitle"), lead: t("awardsLead"), image: { src: "/v2/core/awards-humanitarian-stage-light.webp", alt: "", width: 5184, height: 3456 } }}>
      <Section>
        <div className="grid items-center gap-8 lg:grid-cols-5 lg:gap-12">
          <div className="flex max-w-prose flex-col gap-4 lg:col-span-3">
            <Heading level={2}>{t("awardsIntroTitle")}</Heading>
            <p className="m-0 text-lg text-ink-soft">{t("awardsIntro1")}</p>
            <p className="m-0 text-lg text-ink-soft">{t("awardsIntro2")}</p>
            <div className="pt-2">
              <LinkButton href="#timeline" variant="secondary">
                {t("awardsSeeAll")}
              </LinkButton>
            </div>
          </div>
          <figure className="relative m-0 justify-self-center lg:col-span-2 lg:justify-self-end">
            <Image src="/v2/core/awards-hero.webp" alt={t("awardsHeroAlt")} width={900} height={1200} radius="lg" sizes="(min-width: 1024px) 30vw, 90vw" className="h-auto max-h-144 w-auto" />
            <figcaption className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-md bg-surface-inverse/85 px-3 py-2 text-xs font-semibold text-on-inverse">
              <StarIcon aria-hidden="true" className="size-4" />
              {t("awardsHeroCaption")}
            </figcaption>
          </figure>
        </div>
      </Section>
      <Section title={t("highlights")} tone="muted">
        <ul className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((photo) => (
            <li key={photo.src}>
              <AwardPhotoCard photo={photo} />
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("timeline")} id="timeline">
        <ol className="m-0 flex list-none flex-col gap-10 border-l-2 border-line p-0 pl-6 md:ml-28 md:pl-10">
          {years.map((year) => (
            <li key={year} className="relative">
              <span aria-hidden="true" className="absolute top-2.5 -left-7.75 size-3 rounded-full bg-action ring-4 ring-surface md:-left-11.75" />
              <Heading level={3} size="2xl" className="md:absolute md:-left-36 md:w-20 md:text-right">
                {year}
              </Heading>
              <ul className="m-0 mt-3 grid list-none gap-4 p-0 md:mt-0 lg:grid-cols-2">
                {AWARDS.filter((a) => a.year === year).map((award) => (
                  <li key={award.title} className={`flex flex-col gap-1 rounded-lg border border-line p-4 ${award.major ? "border-l-4 border-l-action" : ""}`}>
                    <p className="m-0 font-semibold text-ink">{award.title}</p>
                    {award.description ? <p className="m-0 text-ink-soft">{award.description}</p> : null}
                    {award.tag ? (
                      <div className="pt-1">
                        <Badge tone="info">{award.tag}</Badge>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Section>
    </ContentTemplate>
  );
}
