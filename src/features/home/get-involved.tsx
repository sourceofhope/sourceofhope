"use client";

import { useTranslations } from "next-intl";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { useHubLink } from "@/components/layout/hub-link";
import { Container } from "@/components/layout/container";
import { CardLink } from "@/components/ui/card";
import { Eyebrow, Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import type { HubState } from "@/lib/hub-url";

type Way = { key: "sponsor" | "tutor" | "volunteer" | "connect" | "epp" } & ({ hub: HubState } | { href: string });

/** In the original site's order. */
const WAYS: Way[] = [
  { key: "sponsor", hub: { action: "give", type: "business" } },
  { key: "tutor", href: "/programs/educationHope" },
  { key: "volunteer", hub: { action: "volunteer" } },
  { key: "connect", href: "/contact" },
  { key: "epp", href: "/careers" },
];

function WayRow({ way }: { way: Way }) {
  const t = useTranslations("Home.involved");
  const hubLink = useHubLink("hub" in way ? way.hub : { action: "volunteer" });
  const link = "hub" in way ? hubLink : { href: way.href };
  return (
    <li className="relative flex items-center justify-between gap-4 rounded-md p-4 transition-colors duration-(--duration-fast) hover:bg-surface-muted motion-reduce:transition-none">
      <CardLink {...link}>{t(`ways.${way.key}`)}</CardLink>
      <ChevronRightIcon className="size-5 shrink-0 text-muted" aria-hidden="true" />
    </li>
  );
}

/**
 * Get involved (design reviews 2026-12-09 and 2026-12-12): the original
 * site's card, a label, a title and five plain links, over the wide
 * service photo, without the parallax. On phones the card overlaps the
 * photo's lower edge.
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
            <div className="flex flex-col gap-2 px-4">
              <Eyebrow>{t("eyebrow")}</Eyebrow>
              <Heading level={2} id="get-involved" className="text-balance">
                {t("title")}
              </Heading>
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
