import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { TextLink } from "@/components/ui/link";
import { EventEditor } from "@/features/portal/event-editor";
import { requirePermissionPage } from "@/lib/auth/guard";
import { getPrograms } from "@/lib/content/loaders";
import { EMPTY_EVENT } from "@/lib/events/editor-schema";
import { canUploadImages } from "@/lib/events/image-upload";
import { sanityConfig } from "@/lib/content/sanity";
import { editorAgreementOptions } from "@/lib/volunteer/agreement-options";

export const metadata: Metadata = { title: "Create event" };

/* /staff/events/new (slice 5.3): a new event, saved as a draft. */
export default async function NewEventPage() {
  await requirePermissionPage("events.manage");
  const t = await getTranslations("Staff.events");
  const programs = (await getPrograms("en")).map((p) => ({ key: p.key, name: p.name }));
  return (
    <PortalPage title={t("create")} lead={t("createLead")}>
      <p className="m-0">
        <TextLink href="/staff/events">{t("back")}</TextLink>
      </p>
      <EventEditor id={null} initial={EMPTY_EVENT} lockedShifts={[]} programs={programs} imageBase={sanityConfig()} canUpload={canUploadImages()} agreements={await editorAgreementOptions()} />
    </PortalPage>
  );
}
