import "server-only";
import { FALLBACK_PROGRAMS, PROGRAM_KEYS, type ProgramContent, type ProgramKey } from "@/content/programs";
import { FALLBACK_OUR_STORY } from "@/content/our-story";
import { FALLBACK_SERVICES, type HelpService, type HowToStart } from "@/content/services";
import { FALLBACK_MEALS_PER_DOLLAR, FALLBACK_PLANNED_GIVING, FALLBACK_SPONSOR_TIERS, type PlannedGivingContent, type SponsorTier } from "@/content/giving";
import { FALLBACK_IMPACT, type ImpactStat } from "@/content/site";
import type { PublicEvent } from "@/lib/db/public-events";
import { IMAGE_PROJECTION, sanityAssetUrl, toContentImage, type ContentImage } from "./image";
import { paragraphs, text } from "./localized";
import { arrangeTeam } from "./team";
import { fetchContent, sanityConfig } from "./sanity";

/*
 * Typed content for pages (Phase 3). Each loader reads Sanity in either
 * shape (today's `production` or v2) and falls back to built-in content where
 * a v2 type doesn't exist yet, so pages always render real copy.
 */

type RawProgram = {
  key: ProgramKey;
  name: unknown;
  summary: unknown;
  about: unknown;
  audience: unknown;
  schedule: unknown;
  heroImage: Parameters<typeof toContentImage>[0];
  gallery: Parameters<typeof toContentImage>[0][] | null;
  participantNeed: ProgramContent["participantNeed"];
};

export async function getPrograms(locale = "en"): Promise<ProgramContent[]> {
  const raw = await fetchContent<RawProgram[]>(
    `*[_type == "program" && defined(key)] | order(order asc) { key, name, summary, about, audience, schedule, participantNeed, "heroImage": heroImage ${IMAGE_PROJECTION}, "gallery": gallery[] ${IMAGE_PROJECTION} }`,
  );
  const fromSanity = new Map(
    (raw ?? []).map((p) => {
      const fallback = FALLBACK_PROGRAMS.find((f) => f.key === p.key)!;
      const image = toContentImage(p.heroImage, locale);
      const program: ProgramContent = {
        key: p.key,
        name: text(p.name, locale) ?? fallback.name,
        summary: text(p.summary, locale) ?? fallback.summary,
        about: paragraphs(p.about, locale).length ? paragraphs(p.about, locale) : fallback.about,
        audience: text(p.audience, locale) ?? fallback.audience,
        schedule: text(p.schedule, locale) ?? fallback.schedule,
        image: image ?? fallback.image,
        gallery: (p.gallery ?? []).map((g) => toContentImage(g, locale)).filter((g): g is ContentImage => g !== null),
        tile: fallback.tile,
        banner: fallback.banner,
        caption: fallback.caption,
        address: fallback.address,
        participantNeed: p.participantNeed ?? fallback.participantNeed,
      };
      if (program.gallery.length === 0) program.gallery = fallback.gallery;
      return [p.key, program] as const;
    }),
  );
  return PROGRAM_KEYS.map((key) => fromSanity.get(key) ?? FALLBACK_PROGRAMS.find((p) => p.key === key)!);
}

export async function getProgram(key: ProgramKey, locale = "en"): Promise<ProgramContent> {
  return (await getPrograms(locale)).find((p) => p.key === key)!;
}

type RawStat = { value: number; suffix?: string; label: unknown; asOf?: string };

export async function getImpactStats(locale = "en"): Promise<ImpactStat[]> {
  const raw = await fetchContent<{ impactStats?: RawStat[] } | null>(`*[_type == "siteSettings"][0]{ impactStats }`);
  const stats = (raw?.impactStats ?? [])
    .map((s) => ({ value: s.value, suffix: s.suffix ?? "", label: text(s.label, locale) ?? "", asOf: s.asOf ?? null }))
    .filter((s) => s.label);
  return stats.length ? stats : [...FALLBACK_IMPACT];
}

export type Story = { title: string; date: string | null; summary: string | null; url: string; image: ContentImage | null };

type RawStory = { title: unknown; date?: string; summary: unknown; url?: string; image: Parameters<typeof toContentImage>[0] };

/** Stories and updates, newest first. */
export async function getStories(limit = 12, locale = "en"): Promise<Story[]> {
  const raw = await fetchContent<RawStory[]>(
    `*[_type == "publication" && defined(url)] | order(date desc) [0...$limit] { title, date, summary, url, "image": image ${IMAGE_PROJECTION} }`,
    { limit },
  );
  return (raw ?? [])
    .map((s) => ({ title: text(s.title, locale) ?? "", date: s.date ?? null, summary: text(s.summary, locale), url: s.url!, image: toContentImage(s.image, locale) }))
    .filter((s) => s.title && /^https?:\/\//.test(s.url));
}

// The team photo now sits beside the quote on Home, so events without a photo use a service photo.
const DEFAULT_EVENT_IMAGE: ContentImage = { src: "/v2/core/TSOH-Service.webp", alt: "", width: 6000, height: 4000 };

/**
 * An event's card and hero image: its Sanity asset when consent is
 * confirmed, else its program's photo, else a general one. Fallback photos
 * are decorative here, since the event title names the card.
 */
export function eventImage(event: PublicEvent): ContentImage {
  const asset = event.image as { asset?: string; alt?: string | null; consentCleared?: boolean } | null;
  const config = sanityConfig();
  if (asset?.asset && asset.consentCleared !== false && config) {
    const built = sanityAssetUrl(asset.asset, config.projectId, config.dataset);
    if (built) return { ...built, alt: asset.alt ?? "" };
  }
  const program = FALLBACK_PROGRAMS.find((p) => p.key === event.programKey);
  return program ? { ...program.image, alt: "" } : DEFAULT_EVENT_IMAGE;
}

export type RecurringProgram = {
  id: string;
  title: string;
  cadence: string | null;
  location: string | null;
  summary: string | null;
  image: ContentImage | null;
  /** Where the card opens: its program's page, else the event's own page. */
  href: string | null;
};

type RawRecurring = { _id: string; title: unknown; cadence?: unknown; location?: string; summary: unknown; image: Parameters<typeof toContentImage>[0]; programKey?: string; url?: string };

/** "December Serving Hope" belongs to Serving Hope: the program whose name the title contains. */
function recurringHref(title: string, raw: RawRecurring): string | null {
  const named = FALLBACK_PROGRAMS.find((p) => p.key === raw.programKey) ?? [...FALLBACK_PROGRAMS].sort((a, b) => b.name.length - a.name.length).find((p) => title.toLowerCase().includes(p.name.toLowerCase()));
  if (named) return `/programs/${named.key}`;
  return raw.url && /^https:\/\//.test(raw.url) ? raw.url : null;
}

/**
 * "Every month" on the Events page. v2 `recurringProgram` documents when
 * they exist. Today's `recurringEvent` documents are monthly copies of the
 * same program, so only the newest one stands in until editors create them.
 */
export async function getRecurringPrograms(locale = "en"): Promise<RecurringProgram[]> {
  const projection = `{ _id, title, cadence, location, summary, programKey, "url": eventPage.url, "image": image ${IMAGE_PROJECTION} }`;
  const v2 = await fetchContent<RawRecurring[]>(`*[_type == "recurringProgram"] | order(coalesce(order, 99) asc, internalName asc) [0...8] ${projection}`);
  const raw = v2?.length ? v2 : await fetchContent<RawRecurring[]>(`*[_type == "recurringEvent"] | order(date desc) [0...1] ${projection}`);
  return (raw ?? [])
    .map((r) => {
      const title = text(r.title, locale) ?? "";
      return { id: r._id, title, cadence: text(r.cadence, locale), location: r.location ?? null, summary: text(r.summary, locale), image: toContentImage(r.image, locale), href: recurringHref(title, r) };
    })
    .filter((r) => r.title);
}

export type OurStory = { mission: string; vision: string; story: string[]; howWeWork: string[] };

export async function getOurStory(locale = "en"): Promise<OurStory> {
  const raw = await fetchContent<{ mission: unknown; vision: unknown; history: unknown; howWeWork: unknown } | null>(`*[_type == "ourStory"][0]{ mission, vision, history, howWeWork }`);
  const story = paragraphs(raw?.history, locale);
  const howWeWork = paragraphs(raw?.howWeWork, locale);
  return {
    mission: text(raw?.mission, locale) ?? FALLBACK_OUR_STORY.mission,
    vision: text(raw?.vision, locale) ?? FALLBACK_OUR_STORY.vision,
    story: story.length ? story : [...FALLBACK_OUR_STORY.story],
    howWeWork: howWeWork.length ? howWeWork : [...FALLBACK_OUR_STORY.howWeWork],
  };
}

export type TeamMember = { slug: string; name: string; title: string | null; shortBio: string | null; bio: string[]; image: ContentImage | null; groupSlug: string };
export type TeamGroup = { slug: string; name: string; description: string | null; members: TeamMember[] };

type RawMember = { name: string; slug?: string; title: unknown; shortBio: unknown; bio: unknown; image: Parameters<typeof toContentImage>[0]; group?: string; current?: boolean | null };
type RawGroup = { name: unknown; internalName?: string; slug?: string; description: unknown; members: RawMember[] };

const MEMBER_PROJECTION = `{ name, "slug": slug.current, title, shortBio, bio, "image": image ${IMAGE_PROJECTION}, "group": teamGroup->slug.current, "current": showOnTeamPage }`;

const toMember = (m: RawMember, locale: string): TeamMember => ({
  slug: m.slug ?? "",
  name: m.name,
  title: text(m.title, locale),
  shortBio: text(m.shortBio, locale),
  bio: paragraphs(m.bio, locale),
  image: toContentImage(m.image, locale),
  groupSlug: m.group ?? "",
});

/** The team page: current people only, leadership first (src/lib/content/team.ts). */
export async function getTeam(locale = "en", now = new Date()): Promise<TeamGroup[]> {
  const raw = await fetchContent<RawGroup[]>(
    `*[_type == "teamGroup"]{ name, internalName, "slug": slug.current, description, "members": *[_type == "teamMember" && references(^._id) && defined(slug.current)] | order(coalesce(order, 99) asc, name asc) ${MEMBER_PROJECTION} }`,
  );
  const groups = (raw ?? [])
    .map((g) => ({ slug: g.slug ?? "", name: text(g.name, locale) ?? g.internalName ?? "", description: text(g.description, locale), members: g.members.map((m) => ({ ...toMember(m, locale), current: m.current })) }))
    .filter((g) => g.name);
  // `current` decides who shows; pages don't need it.
  return arrangeTeam(groups, now).map((g) => ({ ...g, members: g.members.map(({ slug, name, title, shortBio, bio, image, groupSlug }) => ({ slug, name, title, shortBio, bio, image, groupSlug })) }));
}

export async function getTeamMember(slug: string, locale = "en"): Promise<{ member: TeamMember; groupName: string | null; colleagues: TeamMember[] } | null> {
  const raw = await fetchContent<(RawMember & { groupName: unknown; colleagues: RawMember[] }) | null>(
    `*[_type == "teamMember" && slug.current == $slug][0]{ ..., "slug": slug.current, "image": image ${IMAGE_PROJECTION}, "group": teamGroup->slug.current, "groupName": teamGroup->name, "colleagues": *[_type == "teamMember" && references(^.teamGroup._ref) && slug.current != $slug && defined(slug.current)] | order(coalesce(order, 99) asc, name asc) [0...3] ${MEMBER_PROJECTION} }`,
    { slug },
  );
  if (!raw?.name) return null;
  return { member: toMember(raw, locale), groupName: text(raw.groupName, locale), colleagues: raw.colleagues.map((m) => toMember(m, locale)) };
}

export type NewsletterIssue = { title: string; date: string | null; url: string; image: ContentImage | null };

/** The newsletter archive, newest first. */
export async function getNewsletters(limit = 12, locale = "en"): Promise<NewsletterIssue[]> {
  const raw = await fetchContent<{ title: unknown; date?: string; url?: string; image: Parameters<typeof toContentImage>[0] }[]>(
    `*[_type == "newsletter" && defined(url)] | order(coalesce(date, _createdAt) desc) [0...$limit] { title, date, url, "image": image ${IMAGE_PROJECTION} }`,
    { limit },
  );
  return (raw ?? [])
    .map((n) => ({ title: text(n.title, locale) ?? "", date: n.date ?? null, url: n.url!, image: toContentImage(n.image, locale) }))
    .filter((n) => n.title && /^https?:\/\//.test(n.url));
}

export type Product = {
  id: string;
  slug: string;
  title: string;
  price: number;
  shortDescription: string | null;
  description: string[];
  impact: string | null;
  sizes: string[];
  images: ContentImage[];
};

type RawProduct = {
  _id: string;
  externalId?: number;
  slug?: string;
  title: unknown;
  price: number;
  shortDescription: unknown;
  longDescription: unknown;
  impact: unknown;
  size?: string;
  sizes?: string[];
  image: Parameters<typeof toContentImage>[0];
  images: Parameters<typeof toContentImage>[0][] | null;
};

const PRODUCT_PROJECTION = `{ _id, externalId, "slug": slug.current, title, price, shortDescription, longDescription, impact, size, sizes, "image": image ${IMAGE_PROJECTION}, "images": images[] ${IMAGE_PROJECTION} }`;

function toProduct(p: RawProduct, locale: string): Product | null {
  const title = text(p.title, locale);
  if (!title || typeof p.price !== "number") return null;
  const images = [...(p.images ?? []), p.image].map((i) => toContentImage(i, locale)).filter((i): i is ContentImage => i !== null);
  return {
    id: p.externalId != null ? String(p.externalId) : p._id,
    slug: p.slug ?? p._id,
    title,
    price: p.price,
    shortDescription: text(p.shortDescription, locale),
    description: paragraphs(p.longDescription, locale),
    impact: text(p.impact, locale),
    sizes: p.sizes?.length ? p.sizes : p.size ? p.size.split(/[,/]/).map((s) => s.trim()).filter(Boolean) : [],
    images,
  };
}

export async function getProducts(locale = "en"): Promise<Product[]> {
  const raw = await fetchContent<RawProduct[]>(`*[_type == "product"] | order(_createdAt desc) [0...60] ${PRODUCT_PROJECTION}`);
  return (raw ?? []).map((p) => toProduct(p, locale)).filter((p): p is Product => p !== null);
}

/** One product by slug, legacy numeric id or document id (today's URLs use any of them). */
export async function getProduct(id: string, locale = "en"): Promise<Product | null> {
  const raw = await fetchContent<RawProduct | null>(`*[_type == "product" && (slug.current == $id || string(externalId) == $id || _id == $id)][0] ${PRODUCT_PROJECTION}`, { id });
  return raw ? toProduct(raw, locale) : null;
}

type RawService = {
  slug: string;
  need: HelpService["need"];
  program: ProgramKey | null;
  name: unknown;
  summary: unknown;
  whoFor: unknown;
  when: unknown;
  address: string | null;
  bring: unknown;
  cost: unknown;
  howToStart: HowToStart;
  applyUrl: string | null;
  languages: string[] | null;
};

/** Get Help services (spec §9.5), ordered within each need. Built-in services fill in until Sanity has them. */
export async function getServices(locale = "en"): Promise<HelpService[]> {
  const raw = await fetchContent<RawService[]>(
    `*[_type == "service" && defined(slug.current)] | order(order asc) { "slug": slug.current, need, program, name, summary, whoFor, when, address, bring, cost, howToStart, "applyUrl": applyLink.url, languages }`,
  );
  const services = (raw ?? [])
    .map((s): HelpService | null => {
      const name = text(s.name, locale);
      const summary = text(s.summary, locale);
      if (!name || !summary) return null;
      const applyUrl = s.applyUrl?.startsWith("https://") ? (s.applyUrl as `https://${string}`) : null;
      return {
        slug: s.slug,
        need: s.need,
        program: s.program,
        name,
        summary,
        whoFor: text(s.whoFor, locale) ?? "",
        when: text(s.when, locale),
        address: s.address,
        bring: text(s.bring, locale),
        cost: text(s.cost, locale),
        // "Apply online" without a link would be a dead end: fall back to calling.
        howToStart: s.howToStart === "apply" && !applyUrl ? "call" : s.howToStart,
        applyUrl,
        languages: s.languages ?? [],
      };
    })
    .filter((s): s is HelpService => s !== null);
  return services.length ? services : [...FALLBACK_SERVICES];
}

export type GiveContent = {
  mealsPerDollar: number | null;
  programs: { key: ProgramKey; name: string }[];
  planned: PlannedGivingContent;
  tiers: SponsorTier[];
};

type RawGive = {
  settings: { mealsPerDollar?: number | null } | null;
  planned: { intro?: unknown; ways?: { title?: unknown; body?: unknown }[]; legalName?: string; note?: unknown } | null;
  tiers: { tiers?: { key?: string; name?: unknown; monthlyAmount?: number; benefits?: unknown[] }[] } | null;
};

/** What the Give flows show (spec §9.7), from Sanity with built-in fallbacks. */
export async function getGiveContent(locale = "en"): Promise<GiveContent> {
  const [raw, programs] = await Promise.all([
    fetchContent<RawGive>(
      `{ "settings": *[_type == "siteSettings"][0]{ mealsPerDollar }, "planned": *[_type == "plannedGiving"][0]{ intro, ways, legalName, note }, "tiers": *[_type == "sponsorTiers"][0]{ tiers } }`,
    ),
    getPrograms(locale),
  ]);
  const ways = (raw?.planned?.ways ?? [])
    .map((w) => ({ title: text(w.title, locale) ?? "", body: text(w.body, locale) ?? "" }))
    .filter((w) => w.title && w.body);
  const tiers = (raw?.tiers?.tiers ?? [])
    .map((tier): SponsorTier | null => {
      const name = text(tier.name, locale);
      if (!tier.key || !name || !tier.monthlyAmount || tier.monthlyAmount <= 0) return null;
      return { key: tier.key, name, monthlyAmount: tier.monthlyAmount, benefits: (tier.benefits ?? []).map((b) => text(b, locale)).filter((b): b is string => Boolean(b)) };
    })
    .filter((tier): tier is SponsorTier => tier !== null);
  return {
    mealsPerDollar: raw?.settings?.mealsPerDollar ?? FALLBACK_MEALS_PER_DOLLAR,
    programs: programs.map((p) => ({ key: p.key, name: p.name })),
    planned: {
      intro: text(raw?.planned?.intro, locale) ?? FALLBACK_PLANNED_GIVING.intro,
      ways: ways.length ? ways : FALLBACK_PLANNED_GIVING.ways,
      legalName: raw?.planned?.legalName ?? FALLBACK_PLANNED_GIVING.legalName,
      next: text(raw?.planned?.note, locale) ?? FALLBACK_PLANNED_GIVING.next,
      replyDays: FALLBACK_PLANNED_GIVING.replyDays,
    },
    tiers: tiers.length ? tiers : [...FALLBACK_SPONSOR_TIERS],
  };
}
