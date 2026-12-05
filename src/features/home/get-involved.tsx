"use client";

import { useTranslations } from "next-intl";
import { AcademicCapIcon, BriefcaseIcon, BuildingStorefrontIcon, EnvelopeIcon, HandRaisedIcon } from "@heroicons/react/24/outline";
import { useHubLink } from "@/components/layout/hub-link";
import { Card, CardLink } from "@/components/ui/card";
import type { HubState } from "@/lib/hub-url";

type Way = { key: "volunteer" | "tutor" | "sponsor" | "epp" | "connect"; icon: typeof HandRaisedIcon } & ({ hub: HubState } | { href: string });

const WAYS: Way[] = [
  { key: "volunteer", icon: HandRaisedIcon, hub: { action: "volunteer" } },
  { key: "tutor", icon: AcademicCapIcon, href: "/programs/educationHope" },
  { key: "sponsor", icon: BuildingStorefrontIcon, hub: { action: "give", type: "business" } },
  { key: "epp", icon: BriefcaseIcon, href: "/careers" },
  { key: "connect", icon: EnvelopeIcon, href: "/contact" },
];

function WayCard({ way }: { way: Way }) {
  const t = useTranslations("Home.involved");
  const hubLink = useHubLink("hub" in way ? way.hub : { action: "volunteer" });
  const link = "hub" in way ? hubLink : { href: way.href };
  const Icon = way.icon;
  return (
    <Card as="li" interactive>
      <div className="flex items-start gap-4 p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-md bg-surface-muted text-action [&_svg]:size-6" aria-hidden="true">
          <Icon />
        </span>
        <span className="flex flex-col gap-1">
          <CardLink {...link}>{t(`ways.${way.key}.label`)}</CardLink>
          <span className="text-sm text-muted">{t(`ways.${way.key}.hint`)}</span>
        </span>
      </div>
    </Card>
  );
}

/** Get involved (from the original site's "next steps"): every way to help, one tap each. */
export function GetInvolved() {
  return (
    <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
      {WAYS.map((way) => (
        <WayCard key={way.key} way={way} />
      ))}
    </ul>
  );
}
