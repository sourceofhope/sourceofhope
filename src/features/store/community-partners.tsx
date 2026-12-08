import { useTranslations } from "next-intl";
import { HubLinkButton } from "@/components/layout/hub-link";
import { LinkButton } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { ExternalLink } from "@/components/ui/link";
import { COMMUNITY_PARTNERS } from "@/content/community-partners";

/**
 * "Shop beyond our store" (design review 2026-12-05): the community
 * partners whose codes fund our programs, how it works, and how a business
 * becomes a partner or sponsor. It replaces the separate Partners page.
 */
export function CommunityPartners() {
  const t = useTranslations("Store.partners");
  const steps = [t("step1"), t("step2"), t("step3")];
  return (
    <section id="partners" aria-labelledby="partners-title" className="flex scroll-mt-24 flex-col gap-8">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-12">
        <div className="flex flex-col gap-3">
          <Heading level={2} size="2xl" id="partners-title">
            {t("title")}
          </Heading>
          <p className="m-0 text-lg text-ink-soft">{t("lead")}</p>
        </div>
        <div className="flex flex-col gap-3">
          <Heading level={3} size="xl">
            {t("howTitle")}
          </Heading>
          <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step} className="flex items-start gap-3 rounded-lg bg-surface-muted p-4 sm:flex-col">
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-action font-bold text-on-inverse">
                  {i + 1}
                </span>
                <span className="text-ink-soft">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <Heading level={3} size="xl">
          {t("featured")}
        </Heading>
        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {COMMUNITY_PARTNERS.map((partner) => (
            <li key={partner.name} className="flex flex-col gap-2 rounded-lg border border-line p-5">
              <p className="m-0 text-lg font-semibold text-ink">{partner.href ? <ExternalLink href={partner.href}>{partner.name}</ExternalLink> : partner.name}</p>
              {partner.code ? (
                <p className="m-0 text-ink-soft">
                  {t("useCode")} <code className="rounded-sm bg-surface-muted px-2 py-0.5 font-bold text-ink">{partner.code}</code>
                </p>
              ) : null}
              {partner.mentionUs ? <p className="m-0 text-ink-soft">{t("mentionUs")}</p> : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-4 rounded-lg bg-surface-muted p-6 md:flex-row md:items-center md:justify-between md:gap-8">
        <div className="flex max-w-prose flex-col gap-2">
          <Heading level={3} size="xl">
            {t("becomeTitle")}
          </Heading>
          <p className="m-0 text-ink-soft">{t("becomeText")}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <HubLinkButton hub={{ action: "give", type: "business" }}>{t("sponsor")}</HubLinkButton>
          <LinkButton href="/contact" variant="secondary">
            {t("talk")}
          </LinkButton>
        </div>
      </div>
    </section>
  );
}
