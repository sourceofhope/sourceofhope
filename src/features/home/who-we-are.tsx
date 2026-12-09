import { useTranslations } from "next-intl";
import { Container } from "@/components/layout/container";
import { Eyebrow, Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import { TextLink } from "@/components/ui/link";

/**
 * Who we are (design review 2026-12-01): right under the hero, the team
 * photo (line art, fading into the page at its foot) beside the co-founder's words from the original site, and one
 * paragraph on what TSOH does. Copy comes from Our Story.
 */
export function WhoWeAre({ mission, story }: { mission: string; story: string }) {
  const t = useTranslations("Home.about");
  return (
    <section aria-labelledby="who-we-are" className="py-section">
      <Container>
        <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
          <Image
            src="/v2/core/TSOH-Group.webp"
            alt={t("photoAlt")}
            width={1536}
            height={1024}
            sizes="(min-width: 768px) 50vw, 100vw"
            className="h-auto w-full fade-bottom md:col-span-1"
          />
          <div className="flex flex-col gap-5">
            <Eyebrow>{t("eyebrow")}</Eyebrow>
            <Heading level={2} id="who-we-are">
              {t("title")}
            </Heading>
            <figure className="m-0 flex flex-col gap-3 border-l-4 border-action pl-5">
              <blockquote className="m-0 text-xl font-medium text-ink md:text-2xl">{t("quote", { mission })}</blockquote>
              <figcaption className="text-ink-soft">{t("quoteBy")}</figcaption>
            </figure>
            <p className="m-0 text-lg text-ink-soft">{story}</p>
            <p className="m-0">
              <TextLink href="/about">{t("more")}</TextLink>
            </p>
          </div>
        </div>
      </Container>
    </section>
  );
}
