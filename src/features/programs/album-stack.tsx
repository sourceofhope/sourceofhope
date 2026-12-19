import { useTranslations } from "next-intl";
import { Card, CardLink } from "@/components/ui/card";
import { Image } from "@/components/ui/image";
import { formatEventDate } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import type { Album } from "@/lib/events/photos";

/**
 * One event's album on a program page (design review 2026-12-12): its cover
 * photo on a small stack of prints, the event and its date, and how many
 * photos it holds. The whole card opens the album.
 */
export function AlbumStack({ album, href, locale }: { album: Album; href: string; locale: AppLocale }) {
  const t = useTranslations("Programs.albums");
  const cover = album.photos[0];
  return (
    <Card as="li" interactive className="overflow-visible border-0 bg-transparent shadow-none">
      <div className="relative">
        {album.photos.length > 1 ? (
          <>
            <span aria-hidden="true" className="absolute inset-0 translate-x-2 -translate-y-2 rotate-3 rounded-lg bg-surface-muted shadow-sm" />
            <span aria-hidden="true" className="absolute inset-0 -translate-x-1 -translate-y-1 -rotate-2 rounded-lg bg-line shadow-sm" />
          </>
        ) : null}
        <Image src={cover.src} alt="" width={cover.width} height={cover.height} radius="lg" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="relative aspect-4/3 w-full object-cover shadow-md" />
      </div>
      <div className="flex flex-col gap-1 pt-4">
        <CardLink href={href}>{album.title}</CardLink>
        <p className="m-0 text-sm text-ink-soft">{t("meta", { date: formatEventDate(new Date(album.startsAt), locale), count: album.photos.length })}</p>
      </div>
    </Card>
  );
}
