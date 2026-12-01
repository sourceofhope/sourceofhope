import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { IntegrationsList } from "@/features/portal/integrations-list";
import { requirePermissionPage } from "@/lib/auth/guard";
import { integrationStatuses } from "@/lib/integrations";

export const metadata: Metadata = { title: "Integrations" };

/* /staff/integrations (slice 5.6): connection health. integrations.manage with a second factor. Never shows secrets. */
export default async function IntegrationsPage() {
  await requirePermissionPage("integrations.manage", "/staff/integrations");
  const t = await getTranslations("Staff.integrations");
  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <IntegrationsList statuses={integrationStatuses()} />
    </PortalPage>
  );
}
