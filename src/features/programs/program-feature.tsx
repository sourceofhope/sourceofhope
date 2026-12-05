import { useTranslations } from "next-intl";
import { HubLinkButton } from "@/components/layout/hub-link";
import { LinkButton } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import type { ProgramContent } from "@/content/programs";

/**
 * One program on the Programs index (design review 2026-12-01): a photo
 * beside the full description, who it's for and when, and the ways in —
 * the detail the original Programs page had, not a repeat of Home's cards.
 * Rows alternate sides on wide screens.
 */
export function ProgramFeature({ program, flip }: { program: ProgramContent; flip: boolean }) {
  const t = useTranslations("Programs");
  return (
    <li className="grid items-center gap-6 md:grid-cols-2 md:gap-10">
      <Image
        src={program.image.src}
        alt={program.image.alt}
        width={program.image.width}
        height={program.image.height}
        sizes="(min-width: 768px) 50vw, 100vw"
        radius="lg"
        className={`aspect-4/3 w-full object-cover ${flip ? "md:order-2" : ""}`}
      />
      <div className="flex flex-col gap-4">
        <Heading level={2} size="2xl" id={`program-${program.key}`}>
          {program.name}
        </Heading>
        {program.about.map((paragraph) => (
          <p key={paragraph} className="m-0 text-ink-soft">
            {paragraph}
          </p>
        ))}
        {program.audience || program.schedule ? (
          <dl className="m-0 grid gap-3 rounded-md bg-surface-muted p-4 sm:grid-cols-2">
            {program.audience ? (
              <div>
                <dt className="text-sm font-semibold text-muted">{t("whoFor")}</dt>
                <dd className="m-0 text-ink">{program.audience}</dd>
              </div>
            ) : null}
            {program.schedule ? (
              <div>
                <dt className="text-sm font-semibold text-muted">{t("when")}</dt>
                <dd className="m-0 text-ink">{program.schedule}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-1">
          <LinkButton href={`/programs/${program.key}`} aria-label={t("learnMoreAbout", { program: program.name })}>
            {t("learnMore")}
          </LinkButton>
          <HubLinkButton hub={{ action: "volunteer" }} variant="secondary">
            {t("volunteer")}
          </HubLinkButton>
          {program.participantNeed ? (
            <HubLinkButton hub={{ action: "help", need: program.participantNeed }} variant="tertiary" withIcon>
              {t("getHelp")}
            </HubLinkButton>
          ) : null}
        </div>
      </div>
    </li>
  );
}
