import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ListingTemplate } from "@/components/layout/templates";
import { Image } from "@/components/ui/image";
import { PROGRAM_KEYS, type ProgramKey } from "@/content/programs";
import { formatEventDate } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import { getProgram } from "@/lib/content/loaders";
import { getProgramAlbums } from "@/lib/events/photos";

type Props = { params: Promise<{ program: string; slug: string }> };

// Albums appear as staff add photos; each page renders on request and is cached with the events.
export const dynamicParams = true;

const isProgramKey = (value: string): value is ProgramKey => (PROGRAM_KEYS as readonly string[]).includes(value);

async function load(params: Props["params"]) {
  const { program: key, slug } = await params;
  if (!isProgramKey(key)) return null;
  const locale = (await getLocale()) as AppLocale;
  const album = (await getProgramAlbums(key, locale.slice(0, 2)).catch(() => [])).find((a) => a.slug === slug);
  return album ? { key, locale, album } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return {};
  return { title: found.album.title, openGraph: { images: [found.album.photos[0].src] } };
}

/* One event's album (design review 2026-12-12): every photo cleared for the public, in order. */
export default async function AlbumPage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { key, locale, album } = found;
  const t = await getTranslations("Programs.albums");
  const program = await getProgram(key, locale);
  return (
    <ListingTemplate
      header={{
        title: album.title,
        lead: t("meta", { date: formatEventDate(new Date(album.startsAt), locale), count: album.photos.length }),
        back: { href: `/programs/${key}`, label: program.name },
      }}
    >
      <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0 md:grid-cols-3">
        {album.photos.map((photo) => (
          <li key={photo.src}>
            <a href={photo.src} target="_blank" rel="noreferrer" className="block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} radius="md" sizes="(min-width: 768px) 33vw, 50vw" className="aspect-4/3 w-full object-cover" />
              <span className="sr-only">{t("openFull")}</span>
            </a>
          </li>
        ))}
      </ul>
    </ListingTemplate>
  );
}
