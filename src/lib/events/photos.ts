import "server-only";
import { unstable_cache } from "next/cache";
import { sanityAssetUrl, type ContentImage } from "@/lib/content/image";
import { sanityConfig } from "@/lib/content/sanity";
import { db, isDatabaseConfigured } from "@/lib/db/client";
import { EVENTS_TAG } from "@/lib/db/events";

/*
 * Event photos and program albums (design review 2026-12-12). Staff add
 * photos to an event; each event with photos everyone pictured agreed to
 * becomes an album on its program's page. Images live in Sanity.
 */

export type StaffPhoto = { id: string; assetId: string; src: string | null; alt: string; consentCleared: boolean };

/** An event's photos for its Photos tab, in order, cleared or not. */
export async function listEventPhotos(eventId: string): Promise<StaffPhoto[]> {
  const { data, error } = await db().from("event_photos").select("id, asset_id, alt, consent_cleared").eq("event_id", eventId).order("position").order("created_at");
  if (error) throw new Error(`event photos: ${error.message}`);
  const config = sanityConfig();
  return (data ?? []).map((p) => ({
    id: p.id,
    assetId: p.asset_id,
    src: config ? (sanityAssetUrl(p.asset_id, config.projectId, config.dataset)?.src ?? null) : null,
    alt: p.alt,
    consentCleared: p.consent_cleared,
  }));
}

export type Album = { slug: string; title: string; startsAt: string; photos: ContentImage[] };

type AlbumRow = { slug: string; starts_at: string; event_texts: { locale: string; title: string }[]; event_photos: { asset_id: string; alt: string; position: number; consent_cleared: boolean }[] };

async function queryAlbums(programKey: string, locale: string): Promise<Album[]> {
  const config = sanityConfig();
  if (!isDatabaseConfigured() || !config) return [];
  const { data, error } = await db()
    .from("events")
    .select("slug, starts_at, event_texts (locale, title), event_photos!inner (asset_id, alt, position, consent_cleared)")
    .eq("program_key", programKey)
    .in("status", ["published", "archived"])
    .eq("event_photos.consent_cleared", true)
    .order("starts_at", { ascending: false })
    .limit(24);
  if (error) throw new Error(`albums: ${error.message}`);
  return ((data ?? []) as unknown as AlbumRow[]).map((e) => {
    const title = e.event_texts.find((t) => t.locale === locale)?.title ?? e.event_texts.find((t) => t.locale === "en")?.title ?? e.slug;
    const photos = [...e.event_photos]
      .sort((a, b) => a.position - b.position)
      .flatMap((p, i) => {
        const built = sanityAssetUrl(p.asset_id, config.projectId, config.dataset);
        return built ? [{ ...built, alt: p.alt || `${title}, photo ${i + 1}` }] : [];
      });
    return { slug: e.slug, title, startsAt: e.starts_at, photos };
  }).filter((album) => album.photos.length > 0);
}

/** A program's albums, newest event first. Cached with the events; photo changes refresh it. */
export const getProgramAlbums = unstable_cache((programKey: string, locale = "en") => queryAlbums(programKey, locale), ["events:albums"], { tags: [EVENTS_TAG], revalidate: 300 });
