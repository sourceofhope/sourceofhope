import { getTranslations } from "next-intl/server";
import { PortalShell, type PortalNavItem } from "@/components/layout/portal-shell";
import { visibleSections, type PortalSectionKey } from "@/features/portal/sections";
import { requireStaffPage } from "@/lib/auth/guard";

const ICONS: Record<PortalSectionKey, PortalNavItem["icon"]> = {
  overview: "home",
  events: "calendar",
  volunteers: "hand",
  links: "link",
  giving: "gift",
  inquiries: "inbox",
  store: "bag",
  reports: "chart",
  people: "users",
  audit: "log",
  integrations: "plug",
  security: "shield",
};

/* The Staff Portal shell (slice 5.1): signed-in staff only; the sidebar follows their permissions. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { staff } = await requireStaffPage();
  const t = await getTranslations("Staff.sections");
  const nav = visibleSections(staff).map((section) => ({ href: section.href, label: t(section.key), icon: ICONS[section.key] }));
  return (
    <PortalShell name={staff.name} nav={nav}>
      {children}
    </PortalShell>
  );
}
