import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { Heading } from "@/components/ui/heading";
import { EventWorkspace, openEventTab } from "@/features/portal/event-workspace";
import { PhotoRow, PhotoUploader } from "@/features/portal/photo-controls";
import { canUploadImages } from "@/lib/events/image-upload";
import { listEventPhotos } from "@/lib/events/photos";

export const metadata: Metadata = { title: "Photos" };

/*
 * /staff/events/:id/photos (design review 2026-12-12): the event's photos.
 * Cleared ones make the event's album on its program's page. events.manage.
 */
export default async function EventPhotosPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await openEventTab(id, "photos");
  const t = await getTranslations("Staff.photos");
  const photos = await listEventPhotos(id);
  const cleared = photos.filter((p) => p.consentCleared).length;

  return (
    <EventWorkspace session={session} current="photos">
      <p className="m-0 text-ink-soft">{t("lead")}</p>
      {canUploadImages() ? <PhotoUploader eventId={id} /> : <Alert tone="info">{t("notConnected")}</Alert>}
      {photos.length ? (
        <section aria-labelledby="event-photos" className="flex flex-col gap-3">
          <Heading level={2} size="xl" id="event-photos">
            {t("count", { count: photos.length, cleared })}
          </Heading>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {photos.map((photo, index) => (
              <PhotoRow key={photo.id} eventId={id} photo={photo} index={index} />
            ))}
          </ul>
        </section>
      ) : (
        <p className="m-0 text-ink-soft">{t("none")}</p>
      )}
    </EventWorkspace>
  );
}
