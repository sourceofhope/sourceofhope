import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Eyebrow, Heading } from "@/components/ui/heading";
import { Image } from "@/components/ui/image";
import { Container } from "../container";
import { BackLinkRow, PageHeader, type BackLink, type PageHeaderProps, type PageImage } from "../page-header";
import { Section } from "../section";
import { Main } from "./main";

/*
 * Page templates (spec §7). Every route renders exactly one of these, which
 * gives it one `<main>`, one h1 and the shared rhythm. Routes pass content
 * into named slots; they never add their own wrappers or padding.
 */

/**
 * Landing (Home): a custom hero, then sections. The h1 lives in the hero,
 * so the Home route is responsible for it; e2e checks Home has exactly one.
 */
export function LandingTemplate({ hero, children }: { hero: ReactNode; children: ReactNode }) {
  return (
    <Main>
      {hero}
      {children}
    </Main>
  );
}

/**
 * Content (Our Story, Careers, Contact, Partners & Sponsors, Privacy,
 * Terms): PageHeader, then Sections, then an optional closing CtaBand.
 */
export function ContentTemplate({ header, children, cta }: { header: PageHeaderProps; children: ReactNode; cta?: ReactNode }) {
  return (
    <Main>
      <PageHeader {...header} />
      {children}
      {cta}
    </Main>
  );
}

/** Fact: a short titled block (h2) in the Program page's side card. */
function Fact({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <Heading level={2} size="xl" id={id}>
        {title}
      </Heading>
      <div className="text-ink-soft">{children}</div>
    </section>
  );
}

export type ProgramTemplateProps = {
  /** The program's name (h1), one line about it, and its banner photo. */
  header: { title: string; summary: ReactNode; image: PageImage };
  about: ReactNode;
  audience?: ReactNode;
  schedule?: ReactNode;
  /** This program's own ways to help: a designated gift, the Get Help door for its need. */
  support?: ReactNode;
  faq?: ReactNode;
  events?: ReactNode;
  gallery?: ReactNode;
};

/**
 * Program (the program pages; design review 2026-12-12): a banner photo
 * with the name over it, what the program is beside a side card of facts
 * and its own ways to help, the questions and answers, upcoming events,
 * then the photos. The header's Hub buttons cover the general ways to help,
 * so the page doesn't repeat them. Empty slots are left out.
 */
export function ProgramTemplate({ header, about, audience, schedule, support, faq, events, gallery }: ProgramTemplateProps) {
  const t = useTranslations("Layout.program");
  const aboutId = useId();
  const faqId = useId();
  const side = audience || schedule || support;
  return (
    <Main>
      <header className="pt-6">
        <Container>
          <div className="relative flex min-h-96 items-end overflow-hidden rounded-lg bg-surface-inverse md:aspect-21/9 md:min-h-0">
            <Image src={header.image.src} alt={header.image.alt} fill priority sizes="(min-width: 1280px) 1200px, 100vw" className="brightness-75" />
            <div className="relative flex w-full flex-col gap-3 bg-linear-to-t from-surface-inverse/85 via-surface-inverse/40 to-transparent p-6 pt-24 md:p-10 md:pt-32">
              <Heading level={1} size="5xl" surface="inverse" className="text-balance">
                {header.title}
              </Heading>
              <div className="max-w-prose text-lg text-on-inverse-muted md:text-xl">{header.summary}</div>
            </div>
          </div>
        </Container>
      </header>
      <section aria-labelledby={aboutId} className="py-section">
        <Container>
          <div className={side ? "grid gap-10 lg:grid-cols-3 lg:gap-12" : undefined}>
            <div className="flex flex-col gap-4 lg:col-span-2">
              <Heading level={2} id={aboutId}>
                {t("about")}
              </Heading>
              {about}
            </div>
            {side ? (
              <aside className="flex h-fit flex-col gap-6 rounded-lg bg-surface-muted p-6">
                {audience ? <Fact title={t("audience")}>{audience}</Fact> : null}
                {schedule ? <Fact title={t("schedule")}>{schedule}</Fact> : null}
                {support ? <Fact title={t("support")}>{support}</Fact> : null}
              </aside>
            ) : null}
          </div>
        </Container>
      </section>
      {faq ? (
        <section aria-labelledby={faqId} className="bg-surface-muted py-section">
          <Container>
            <div className="grid gap-6 lg:grid-cols-3 lg:gap-12">
              <Heading level={2} id={faqId}>
                {t("faq")}
              </Heading>
              <div className="lg:col-span-2">{faq}</div>
            </div>
          </Container>
        </section>
      ) : null}
      {events ? <Section title={t("events")}>{events}</Section> : null}
      {gallery ? (
        <Section title={t("gallery")} tone="muted">
          {gallery}
        </Section>
      ) : null}
    </Main>
  );
}

/**
 * Listing (Programs, Events, News & Media, Team, Store): PageHeader, optional
 * filters, the grid or list, then pagination or "load more". Item titles are
 * h2 in a flat list, or h3 when the list is grouped under h2s (events by month).
 */
export function ListingTemplate({
  header,
  filters,
  children,
  footer,
  bleed = false,
}: {
  header: PageHeaderProps;
  filters?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Children span the full width with no section padding (the Programs scroll cards). */
  bleed?: boolean;
}) {
  if (bleed)
    return (
      <Main>
        <PageHeader {...header} />
        {children}
      </Main>
    );
  return (
    <Main>
      <PageHeader {...header} />
      <Section>
        {filters ? <div className="mb-8">{filters}</div> : null}
        {children}
        {footer ? <div className="mt-10 flex justify-center">{footer}</div> : null}
      </Section>
    </Main>
  );
}

export type DetailTemplateProps = {
  back: BackLink;
  /** The h1: a person's name or a product's name. */
  title: string;
  eyebrow?: string;
  /** Short facts under the title: a role, a price. */
  meta?: ReactNode;
  /** The photo, or a product's images. */
  media: ReactNode;
  /** The bio or description, then any actions. */
  children: ReactNode;
  /** "More from the team", "You might also like". */
  related?: { title: string; content: ReactNode };
};

/** Detail (team profile, product): back link, h1, media beside the body, related items. */
export function DetailTemplate({ back, title, eyebrow, meta, media, children, related }: DetailTemplateProps) {
  return (
    <Main>
      <div className="py-section-sm">
        <Container>
          <div className="mb-6">
            <BackLinkRow {...back} />
          </div>
          <div className="grid gap-8 md:grid-cols-2 lg:gap-12">
            <div>{media}</div>
            <div className="flex flex-col gap-4">
              {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
              <Heading level={1}>{title}</Heading>
              {meta ? <div className="text-lg text-muted">{meta}</div> : null}
              <div className="mt-2 flex flex-col gap-6">{children}</div>
            </div>
          </div>
        </Container>
      </div>
      {related ? (
        <Section title={related.title} tone="muted">
          {related.content}
        </Section>
      ) : null}
    </Main>
  );
}

/**
 * Utility (cart, checkout, success, 404, 500): a short heading and focused
 * content in a narrow column. No PageHeader band, no decoration.
 */
export function UtilityTemplate({ title, lead, children, width = "prose" }: { title: string; lead?: ReactNode; children?: ReactNode; width?: "prose" | "page" }) {
  return (
    <Main>
      <div className="py-section">
        <Container width={width}>
          <div className="flex flex-col gap-4">
            <Heading level={1} size="3xl">
              {title}
            </Heading>
            {lead ? <div className="text-lg text-ink-soft">{lead}</div> : null}
          </div>
          {children ? <div className="mt-8 flex flex-col gap-6">{children}</div> : null}
        </Container>
      </div>
    </Main>
  );
}
