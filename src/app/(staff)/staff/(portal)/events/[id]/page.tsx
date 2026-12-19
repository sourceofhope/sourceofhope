import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Alert } from "@/components/ui/alert";
import { EventEditor } from "@/features/portal/event-editor";
import { EventWorkspace, openEventTab } from "@/features/portal/event-workspace";
import { PublishPanel } from "@/features/portal/publish-panel";
import { getPrograms } from "@/lib/content/loaders";
import { sanityConfig } from "@/lib/content/sanity";
import { loadEditorEvent } from "@/lib/events/editor";
import { canUploadImages } from "@/lib/events/image-upload";
import { publishingState } from "@/lib/events/publishing";
import { hasPermission } from "@/lib/permissions";
import { editorAgreementOptions } from "@/lib/volunteer/agreement-options";

export const metadata: Metadata = { title: "Event details" };

/* /staff/events/:id (slices 5.3, 5.4): the event's Details tab, the editor and the publishing panel. */
export default async function EventDetailsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const session = await openEventTab(id, "details");
  const event = await loadEditorEvent(id);
  if (!event) notFound();
  const t = await getTranslations("Staff.events");
  const { created } = await searchParams;
  const programs = (await getPrograms("en")).map((p) => ({ key: p.key, name: p.name }));
  const { staff } = session;

  return (
    <EventWorkspace session={session} current="details">
      {created ? <Alert tone="success">{t("createdNote")}</Alert> : null}
      {hasPermission(staff, "events.publish") ? <PublishPanel eventId={event.id} state={publishingState(event)} /> : null}
      {hasPermission(staff, "events.manage") ? (
        <EventEditor id={event.id} initial={event.form} lockedShifts={event.lockedShifts} programs={programs} imageBase={sanityConfig()} canUpload={canUploadImages()} agreements={await editorAgreementOptions(event.form.requiredAgreements)} />
      ) : (
        <Alert tone="info">{t("readOnly")}</Alert>
      )}
    </EventWorkspace>
  );
}
