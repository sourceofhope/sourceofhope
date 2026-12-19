import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { LinkButton } from "@/components/ui/button";
import { EventsTable, type GroupAction } from "@/features/portal/events-table";
import { formatEventDate, formatTime } from "@/i18n/format";
import { requireAnyPermissionPage } from "@/lib/auth/guard";
import { listEditorEvents } from "@/lib/events/editor";
import { eventHome, EVENTS_SECTION_REQUIRES } from "@/lib/events/workspace-rules";
import { hasPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Events" };

/*
 * /staff/events (slice 5.3; design review 2026-12-12): every event, newest
 * first. Each opens its workspace at the first tab the person can use;
 * ticking several offers the group actions their toggles allow.
 */
export default async function EventsPage() {
  const { staff } = await requireAnyPermissionPage(EVENTS_SECTION_REQUIRES);
  const t = await getTranslations("Staff.events");
  const events = await listEditorEvents();
  const actions: GroupAction[] = [...(hasPermission(staff, "rosters.export") ? (["attendees"] as const) : []), ...(hasPermission(staff, "reports.view") ? (["report"] as const) : [])];
  const rows = events.map((event) => {
    const starts = new Date(event.startsAt);
    return {
      id: event.id,
      title: event.title,
      href: eventHome(staff, event.id),
      when: t("at", { date: formatEventDate(starts, "en-US"), time: formatTime(starts, "en-US") }),
      status: event.status,
      platforms:
        (["eventbrite", "facebook_packet"] as const)
          .filter((p) => event.publications[p] && event.publications[p] !== "not_published")
          .map((p) => t(`platforms.${p}`))
          .join(", ") || t("websiteOnly"),
    };
  });

  return (
    <PortalPage title={t("title")} lead={t("lead")} actions={hasPermission(staff, "events.manage") ? <LinkButton href="/staff/events/new">{t("create")}</LinkButton> : null}>
      <EventsTable rows={rows} actions={actions} />
    </PortalPage>
  );
}
