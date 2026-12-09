import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
import { Stat, StatList } from "@/components/ui/stat";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { getOverview } from "@/features/portal/overview";
import { formatEventDate, formatTime } from "@/i18n/format";
import { requireStaffPage } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Overview" };

/* /staff: the Overview (slice 5.1, spec §15). */
export default async function StaffOverviewPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { staff } = await requireStaffPage();
  const t = await getTranslations("Staff.overview");
  const { denied } = await searchParams;
  const overview = await getOverview(staff);
  const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(staff, p);
  const { pendingAgreements, intakeReviews, newInquiries } = overview.attention;
  const attention = [
    pendingAgreements !== null ? { label: t("attention.pendingAgreements"), value: pendingAgreements } : null,
    intakeReviews !== null ? { label: t("attention.intakeReviews"), value: intakeReviews } : null,
    newInquiries !== null ? { label: t("attention.newInquiries"), value: newInquiries } : null,
  ].filter((item): item is { label: string; value: number } => item !== null);

  return (
    <PortalPage
      title={t("title", { name: staff.name })}
      lead={t("lead")}
      actions={
        <>
          {can("events.manage") ? <LinkButton href="/staff/events/new">{t("actions.createEvent")}</LinkButton> : null}
          {can("events.publish") ? (
            <LinkButton href="/staff/links" variant="secondary">
              {t("actions.links")}
            </LinkButton>
          ) : null}
          {can("agreements.manage") || can("volunteers.manage") ? (
            <LinkButton href="/staff/volunteers?status=waiting" variant="secondary">
              {t("actions.pendingAgreements")}
            </LinkButton>
          ) : null}
          {can("rosters.export") ? (
            <LinkButton href="/staff/volunteers/print" variant="secondary">
              {t("actions.printRoster")}
            </LinkButton>
          ) : null}
        </>
      }
    >
      {denied ? <Alert tone="warning">{t("denied")}</Alert> : null}

      {attention.length ? (
        <section aria-labelledby="attention" className="flex flex-col gap-4">
          <Heading level={2} size="xl" id="attention">
            {t("attention.title")}
          </Heading>
          <StatList>
            {attention.map((item) => (
              <Stat key={item.label} value={String(item.value)} label={item.label} />
            ))}
          </StatList>
        </section>
      ) : null}

      {overview.events ? (
        <section aria-labelledby="upcoming" className="flex flex-col gap-4">
          <Heading level={2} size="xl" id="upcoming">
            {t("events.title")}
          </Heading>
          {overview.events.length ? (
            <Table caption={t("events.caption")} hideCaption>
              <TableHead>
                <tr>
                  <Th>{t("events.event")}</Th>
                  <Th>{t("events.when")}</Th>
                  <Th>{t("events.status")}</Th>
                  <Th>{t("events.signedUp")}</Th>
                  <Th>{t("events.pending")}</Th>
                </tr>
              </TableHead>
              <tbody>
                {overview.events.map((event) => {
                  const starts = new Date(event.startsAt);
                  return (
                    <tr key={event.id}>
                      <Td>{can("events.manage") ? <TextLink href={`/staff/events/${event.id}`}>{event.title}</TextLink> : event.title}</Td>
                      <Td>{t("events.at", { date: formatEventDate(starts, "en-US"), time: formatTime(starts, "en-US") })}</Td>
                      <Td>
                        <Badge tone={event.status === "published" ? "success" : "neutral"}>{t(`status.${event.status as "draft" | "published"}`)}</Badge>
                      </Td>
                      <Td>{event.signedUp}</Td>
                      <Td>{event.pending}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : (
            <p className="m-0 text-ink-soft">{t("events.none")}</p>
          )}
        </section>
      ) : null}

      {!attention.length && !overview.events ? <p className="m-0 text-ink-soft">{t("nothingYet")}</p> : null}
    </PortalPage>
  );
}
