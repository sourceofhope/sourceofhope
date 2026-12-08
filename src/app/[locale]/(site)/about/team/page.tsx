import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ListingTemplate } from "@/components/layout/templates";
import { EmptyState } from "@/components/ui/empty-state";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
import { LeaderCard } from "@/features/team/leader-card";
import { TeamCard } from "@/features/team/team-card";
import type { AppLocale } from "@/i18n/locales";
import { localeAlternates } from "@/i18n/metadata";
import { getTeam } from "@/lib/content/loaders";
import { cohortTerm } from "@/lib/content/team";
import { PAGE_IMAGES } from "@/content/page-images";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("About");
  const locale = (await getLocale()) as AppLocale;
  return { title: t("teamTitle"), description: t("teamMeta"), alternates: localeAlternates("/about/team", locale) };
}

/*
 * Team (spec §10.6, design review 2026-12-01): current people only.
 * Leadership groups (Executive Board, Directors Board, Staff) as profile
 * cards with a short bio; the current Emerging Professionals cohort as one
 * compact grid, with a way to join the next one.
 */
export default async function TeamPage() {
  const locale = (await getLocale()) as AppLocale;
  const t = await getTranslations("About");
  const groups = await getTeam(locale);
  const leadership = groups.filter((g) => cohortTerm(g.name) === null);
  const cohorts = groups.filter((g) => cohortTerm(g.name) !== null);

  return (
    <ListingTemplate header={{ title: t("teamTitle"), lead: t("teamLead"), image: PAGE_IMAGES.family }}>
      {groups.length ? (
        <div className="flex flex-col gap-section-sm">
          {leadership.map((group) => (
            <section key={group.slug} aria-labelledby={`group-${group.slug}`} className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Heading level={2} size="2xl" id={`group-${group.slug}`}>
                  {group.name}
                </Heading>
                {group.description ? <p className="m-0 max-w-prose text-muted">{group.description}</p> : null}
              </div>
              <ul className="m-0 grid list-none gap-4 p-0 lg:grid-cols-2">
                {group.members.map((member) => (
                  <LeaderCard key={member.slug} member={member} />
                ))}
              </ul>
            </section>
          ))}

          {cohorts.length ? (
            <section aria-labelledby="group-epp" className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Heading level={2} size="2xl" id="group-epp">
                  {t("eppTitle")}
                </Heading>
                <p className="m-0 max-w-prose text-muted">
                  {t("eppLead", { cohort: cohorts.map((g) => g.name).join(" · ") })} <TextLink href="/careers">{t("eppJoin")}</TextLink>
                </p>
              </div>
              <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 lg:grid-cols-5">
                {cohorts.flatMap((group) => group.members).map((member) => (
                  <TeamCard key={member.slug} member={member} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : (
        <EmptyState level={2} title={t("teamEmptyTitle")} />
      )}
    </ListingTemplate>
  );
}
