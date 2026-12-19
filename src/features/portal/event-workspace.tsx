import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BackLinkRow } from "@/components/layout/page-header";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { formatEventDate, formatTime } from "@/i18n/format";
import { requireAnyPermissionPage, type StaffSession } from "@/lib/auth/guard";
import { loadEventHeader, type EventHeader } from "@/lib/events/workspace";
import { eventTabs, tabHref, TAB_REQUIRES, type EventTab } from "@/lib/events/workspace-rules";
import { SectionTabs } from "./list-view";

const STATUS_TONE = { draft: "neutral", published: "success", cancelled: "danger", archived: "neutral" } as const;

/**
 * Open one tab of an event's workspace: checks the tab's toggles, loads the
 * event (404 when there's none) and returns both for the page.
 */
export async function openEventTab(id: string, tab: EventTab): Promise<StaffSession & { event: EventHeader }> {
  const session = await requireAnyPermissionPage(TAB_REQUIRES[tab]);
  const event = await loadEventHeader(id);
  if (!event) notFound();
  return { ...session, event };
}

/**
 * The frame every event page shares (design review 2026-12-12): the
 * event's name as the h1, when it is and its status, a way back to the
 * list, and the tabs this person can use.
 */
export async function EventWorkspace({ session, current, actions, children }: { session: StaffSession & { event: EventHeader }; current: EventTab; actions?: ReactNode; children: ReactNode }) {
  const t = await getTranslations("Staff.workspace");
  const ts = await getTranslations("Staff.events");
  const { event } = session;
  const starts = new Date(event.startsAt);
  return (
    <PortalPage
      title={event.title}
      lead={
        <span className="flex flex-wrap items-center gap-3">
          <span>{ts("at", { date: formatEventDate(starts, "en-US"), time: formatTime(starts, "en-US") })}</span>
          <Badge tone={STATUS_TONE[event.status]}>{ts(`status.${event.status}`)}</Badge>
        </span>
      }
      actions={actions}
    >
      <div className="flex flex-col gap-4 print:hidden">
        <BackLinkRow href="/staff/events" label={t("back")} />
        <SectionTabs label={t("tabsLabel")} items={eventTabs(session.staff).map((tab) => ({ href: tabHref(event.id, tab), label: t(`tabs.${tab}`), current: tab === current }))} />
      </div>
      {children}
    </PortalPage>
  );
}
