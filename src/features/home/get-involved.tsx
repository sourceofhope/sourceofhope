"use client";

import { useTranslations } from "next-intl";
import { AcademicCapIcon, BriefcaseIcon, BuildingStorefrontIcon, ChevronRightIcon, EnvelopeIcon, HandRaisedIcon } from "@heroicons/react/24/outline";
import { useHubLink } from "@/components/layout/hub-link";
import { Container } from "@/components/layout/container";
import { CardLink } from "@/components/ui/card";
import { Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import type { HubState } from "@/lib/hub-url";

type Way = { key: "volunteer" | "tutor" | "sponsor" | "epp" | "connect"; icon: typeof HandRaisedIcon } & ({ hub: HubState } | { href: string });

const WAYS: Way[] = [
  { key: "volunteer", icon: HandRaisedIcon, hub: { action: "volunteer" } },
  { key: "tutor", icon: AcademicCapIcon, href: "/programs/educationHope" },
  { key: "sponsor", icon: BuildingStorefrontIcon, hub: { action: "give", type: "business" } },
  { key: "epp", icon: BriefcaseIcon, href: "/careers" },
  { key: "connect", icon: EnvelopeIcon, href: "/contact" },
];

function WayRow({ way }: { way: Way }) {
  const t = useTranslations("Home.involved");
  const hubLink = useHubLink("hub" in way ? way.hub : { action: "volunteer" });
  const link = "hub" in way ? hubLink : { href: way.href };
  const Icon = way.icon;
  return (
    <li className="relative flex items-center gap-4 rounded-md p-3 transition-colors duration-(--duration-fast) hover:bg-surface-muted motion-reduce:transition-none">
      <span className="grid size-11 shrink-0 place-items-center rounded-md bg-surface-muted text-action [&_svg]:size-6" aria-hidden="true">
        <Icon />
      </span>
      <span className="flex grow flex-col gap-0.5">
        <CardLink {...link}>{t(`ways.${way.key}.label`)}</CardLink>
        <span className="text-sm text-muted">{t(`ways.${way.key}.hint`)}</span>
      </span>
      <ChevronRightIcon className="size-5 shrink-0 text-muted" aria-hidden="true" />
    </li>
  );
}

/**
 * Get involved (design review 2026-12-09): the original site's look, a wide
 * service photo with the ways to help on a card over it, without the
 * parallax. On phones the card overlaps the photo's lower edge.
 */
export function GetInvolved() {
  const t = useTranslations("Home.involved");
  return (
    <section aria-labelledby="get-involved" className="relative bg-surface-muted md:py-section-lg">
      <div className="relative h-64 sm:h-80 md:absolute md:inset-0 md:h-auto">
        <Image src="/v2/core/TSOH-Service.webp" alt="" fill sizes="100vw" className="brightness-75" />
      </div>
      <Container>
        <div className="relative -mt-16 flex pb-section md:mt-0 md:justify-end md:pb-0">
          <div className="flex w-full flex-col gap-4 rounded-lg bg-surface p-5 shadow-overlay md:w-1/2 md:p-6 lg:w-2/5">
            <div className="flex flex-col gap-2 px-3">
              <Heading level={2} id="get-involved">
                {t("title")}
              </Heading>
              <p className="m-0 text-muted">{t("lead")}</p>
            </div>
            <ul className="m-0 flex list-none flex-col p-0">
              {WAYS.map((way) => (
                <WayRow key={way.key} way={way} />
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}
