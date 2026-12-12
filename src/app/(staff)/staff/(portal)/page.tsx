import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/link";
import { visibleSections } from "@/features/portal/sections";
import { requireStaffPage } from "@/lib/auth/guard";

export const metadata: Metadata = { title: "Staff Portal" };

/*
 * /staff: the portal's front door. Staff go straight to their first section
 * (Events for most). After a refused page, it says so and lists where they
 * can go instead.
 */
export default async function StaffHomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { staff } = await requireStaffPage();
  const { denied } = await searchParams;
  const sections = visibleSections(staff);
  if (!denied && sections.length) redirect(sections[0].href);

  const t = await getTranslations("Staff.home");
  const names = await getTranslations("Staff.sections");
  return (
    <PortalPage title={t("title", { name: staff.name })}>
      {denied ? <Alert tone="warning">{t("denied")}</Alert> : null}
      {sections.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {sections.map((section) => (
            <li key={section.key}>
              <TextLink href={section.href}>{names(section.key)}</TextLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-ink-soft">{t("nothingYet")}</p>
      )}
    </PortalPage>
  );
}
