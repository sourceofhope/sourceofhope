import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { TextLink } from "@/components/ui/link";
import { EventEditor } from "@/features/portal/event-editor";
import { PublishPanel } from "@/features/portal/publish-panel";
import { requireAnyPermissionPage } from "@/lib/auth/guard";
import { getPrograms } from "@/lib/content/loaders";
import { sanityConfig } from "@/lib/content/sanity";
import { loadEditorEvent } from "@/lib/events/editor";
import { canUploadImages } from "@/lib/events/image-upload";
import { publishingState } from "@/lib/events/publishing";
import { hasPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Edit event" };

/* /staff/events/:id (slices 5.3, 5.4): the editor and the publishing panel. */
export default async function EditEventPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const { staff } = await requireAnyPermissionPage(["events.manage", "events.publish"], `/staff/events/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const event = await loadEditorEvent(id);
  if (!event) notFound();
  const t = await getTranslations("Staff.events");
  const { created } = await searchParams;
  const programs = (await getPrograms("en")).map((p) => ({ key: p.key, name: p.name }));
  const canEdit = hasPermission(staff, "events.manage");

  return (
    <PortalPage title={event.form.title} lead={<Badge tone={event.status === "published" ? "success" : "neutral"}>{t(`status.${event.status}`)}</Badge>}>
      <p className="m-0">
        <TextLink href="/staff/events">{t("back")}</TextLink>
      </p>
      {created ? <Alert tone="success">{t("createdNote")}</Alert> : null}
      {hasPermission(staff, "events.publish") ? <PublishPanel eventId={event.id} state={publishingState(event)} /> : null}
      {canEdit ? (
        <EventEditor id={event.id} initial={event.form} lockedShifts={event.lockedShifts} programs={programs} imageBase={sanityConfig()} canUpload={canUploadImages()} />
      ) : (
        <Alert tone="info">{t("readOnly")}</Alert>
      )}
    </PortalPage>
  );
}
