import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BackLinkRow } from "@/components/layout/page-header";
import { PortalPage } from "@/components/layout/portal-shell";
import { QrScanner } from "@/features/portal/qr-scanner";
import { requirePermissionPage } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "QR scanner" };

/* /staff/toolbox/scanner (design review 2026-12-12): scan a QR code with this device's camera. */
export default async function ScannerPage() {
  await requirePermissionPage("volunteers.manage");
  const t = await getTranslations("Staff.toolbox");
  return (
    <PortalPage title={t("scanner.title")} lead={t("scanner.lead")}>
      <div>
        <BackLinkRow href="/staff/toolbox" label={t("back")} />
      </div>
      <QrScanner />
    </PortalPage>
  );
}
