import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { formatEventDate, formatTime } from "@/i18n/format";
import { requireAnyPermissionPage } from "@/lib/auth/guard";
import { listEditorEvents } from "@/lib/events/editor";
import { hasPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Events" };

const STATUS_TONE = { draft: "neutral", published: "success", cancelled: "danger", archived: "neutral" } as const;

/* /staff/events (slice 5.3): every event, newest first, with where it's published. */
export default async function EventsPage() {
  const { staff } = await requireAnyPermissionPage(["events.manage", "events.publish"], "/staff/events");
  const t = await getTranslations("Staff.events");
  const events = await listEditorEvents();
  const canEdit = hasPermission(staff, "events.manage");
  return (
    <PortalPage title={t("title")} lead={t("lead")} actions={canEdit ? <LinkButton href="/staff/events/new">{t("create")}</LinkButton> : null}>
      <Table caption={t("caption")} hideCaption>
        <TableHead>
          <tr>
            <Th>{t("columns.event")}</Th>
            <Th>{t("columns.when")}</Th>
            <Th>{t("columns.status")}</Th>
            <Th>{t("columns.platforms")}</Th>
          </tr>
        </TableHead>
        <tbody>
          {events.map((event) => {
            const starts = new Date(event.startsAt);
            return (
              <tr key={event.id}>
                <Td>
                  <TextLink href={`/staff/events/${event.id}`}>{event.title}</TextLink>
                </Td>
                <Td>{t("at", { date: formatEventDate(starts, "en-US"), time: formatTime(starts, "en-US") })}</Td>
                <Td>
                  <Badge tone={STATUS_TONE[event.status]}>{t(`status.${event.status}`)}</Badge>
                </Td>
                <Td>
                  {(["eventbrite", "facebook_packet"] as const)
                    .filter((p) => event.publications[p] && event.publications[p] !== "not_published")
                    .map((p) => t(`platforms.${p}`))
                    .join(", ") || t("websiteOnly")}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </PortalPage>
  );
}
