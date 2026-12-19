import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { ScannedPartyView } from "@/features/portal/scanned-party";
import { requirePermissionPage } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Check in a party" };

/*
 * /staff/scan#c=… (design review 2026-12-12): where a party's check-in QR
 * opens, from a phone's camera or the Toolbox scanner. The code stays in
 * the fragment; the page reads it in the browser and asks the server.
 */
export default async function ScanPage() {
  await requirePermissionPage("volunteers.manage");
  const t = await getTranslations("Staff.scan");
  return (
    <PortalPage title={t("title")}>
      <ScannedPartyView />
    </PortalPage>
  );
}
