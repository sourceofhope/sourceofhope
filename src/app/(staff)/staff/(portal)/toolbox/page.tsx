import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Card, CardLink } from "@/components/ui/card";
import { requireAnyPermissionPage } from "@/lib/auth/guard";
import { toolHref, TOOLBOX_REQUIRES, visibleTools } from "@/lib/events/toolbox-rules";

export const metadata: Metadata = { title: "Toolbox" };

/* /staff/toolbox (design review 2026-12-12): the tools this person can use. */
export default async function ToolboxPage() {
  const { staff } = await requireAnyPermissionPage(TOOLBOX_REQUIRES);
  const t = await getTranslations("Staff.toolbox");
  return (
    <PortalPage title={t("title")} lead={t("lead")}>
      <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-3">
        {visibleTools(staff).map((tool) => (
          <Card key={tool} as="li" interactive>
            <div className="flex flex-col gap-2 p-5">
              <CardLink href={toolHref(tool)}>{t(`${tool}.title`)}</CardLink>
              <p className="m-0 text-sm text-ink-soft">{t(`${tool}.lead`)}</p>
            </div>
          </Card>
        ))}
      </ul>
    </PortalPage>
  );
}
