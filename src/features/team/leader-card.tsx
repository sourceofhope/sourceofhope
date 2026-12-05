import { useTranslations } from "next-intl";
import { Card, CardLink } from "@/components/ui/card";
import { Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import type { TeamMember } from "@/lib/content/loaders";

/** LeaderCard: a board or staff member with their photo, title and short bio (team page, design review 2026-12-01). */
export function LeaderCard({ member }: { member: TeamMember }) {
  const t = useTranslations("About");
  const image = member.image ?? { src: "/v2/core/Member-Placeholder.webp", alt: "", width: 600, height: 600 };
  return (
    <Card as="li" interactive>
      <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
        <Image src={image.src} alt="" width={image.width} height={image.height} sizes="(min-width: 640px) 160px, 100vw" radius="md" className="aspect-square w-full shrink-0 object-cover sm:w-40" />
        <div className="flex min-w-0 flex-col gap-1">
          <Heading level={3} size="xl">
            <CardLink href={`/about/team/${member.slug}`}>{member.name}</CardLink>
          </Heading>
          {member.title ? <p className="m-0 font-semibold text-ink-soft">{member.title}</p> : null}
          {member.shortBio ? <p className="m-0 line-clamp-4 text-sm text-muted">{member.shortBio}</p> : null}
          <p className="m-0 pt-1 text-sm font-semibold text-action" aria-hidden="true">
            {t("readProfile")}
          </p>
        </div>
      </div>
    </Card>
  );
}
