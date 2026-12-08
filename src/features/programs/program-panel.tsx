import { useTranslations } from "next-intl";
import { MapPinIcon } from "@heroicons/react/20/solid";
import { HubLinkButton } from "@/components/layout/hub-link";
import { LinkButton } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import type { ProgramContent } from "@/content/programs";

/**
 * One program on the Programs index. Wide screens: a sticky full-height
 * banner photo with the program's card on alternating sides (ProgramStack
 * drives the scroll effect). Phones: the photo on top of a plain card.
 */
export function ProgramPanel({ program, side }: { program: ProgramContent; side: "start" | "end" }) {
  const t = useTranslations("Programs");
  const headingId = `program-${program.key}`;
  return (
    <article
      aria-labelledby={headingId}
      className="relative overflow-hidden rounded-lg border border-line bg-surface lg:sticky lg:top-(--header-height) lg:h-below-header lg:rounded-none lg:rounded-t-lg lg:border-0 lg:bg-transparent lg:panel-dim"
    >
      <Image
        src={program.banner.src}
        alt={program.banner.alt}
        width={program.banner.width}
        height={program.banner.height}
        sizes="100vw"
        style={program.banner.position ? { objectPosition: program.banner.position } : undefined}
        className="aspect-video w-full object-cover lg:absolute lg:inset-0 lg:aspect-auto lg:h-full lg:brightness-75 lg:contrast-110"
      />
      <div className={`relative grid h-full items-center lg:px-16 ${side === "start" ? "lg:justify-items-start" : "lg:justify-items-end"}`}>
        <div className="flex flex-col gap-3 p-5 md:p-6 lg:w-2/5 lg:max-w-120 lg:rounded-lg lg:bg-surface lg:p-8 lg:shadow-lg">
          <Heading level={2} size="2xl" id={headingId}>
            {program.name}
          </Heading>
          <p className="m-0 text-lg font-semibold text-balance text-ink">{program.caption}</p>
          {program.address ? (
            <p className="m-0 inline-flex w-fit items-center gap-2 rounded-full border border-line px-3 py-1 text-sm text-ink-soft">
              <MapPinIcon aria-hidden="true" className="size-4 shrink-0" />
              {program.address}
            </p>
          ) : null}
          <p className="m-0 text-ink-soft">{program.summary}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <LinkButton href={`/programs/${program.key}`} aria-label={t("learnMoreAbout", { program: program.name })}>
              {t("learnMore")}
            </LinkButton>
            <HubLinkButton hub={{ action: "volunteer" }} variant="secondary">
              {t("volunteer")}
            </HubLinkButton>
          </div>
        </div>
      </div>
    </article>
  );
}
