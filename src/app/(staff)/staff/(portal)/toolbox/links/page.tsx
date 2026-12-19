import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BackLinkRow } from "@/components/layout/page-header";
import { PortalPage } from "@/components/layout/portal-shell";
import { LinkBuilder } from "@/features/portal/link-builder";
import { SavedLinks } from "@/features/portal/saved-links";
import { requirePermissionPage } from "@/lib/auth/guard";
import { env } from "@/lib/env.server";

export const metadata: Metadata = { title: "Links & QR codes" };

/* /staff/toolbox/links (slice 5.5; design review 2026-12-12): campaign links and QR codes not tied to one event. Event links live on the event. */
export default async function ToolboxLinksPage() {
  await requirePermissionPage("events.publish");
  const t = await getTranslations("Staff.toolbox");
  return (
    <PortalPage title={t("links.title")} lead={t("links.lead")}>
      <div>
        <BackLinkRow href="/staff/toolbox" label={t("back")} />
      </div>
      <LinkBuilder events={[]} siteUrl={env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org"} />
      <SavedLinks eventId={null} />
    </PortalPage>
  );
}
