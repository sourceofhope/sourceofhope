import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Alert } from "@/components/ui/alert";
import { Heading } from "@/components/ui/heading";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { EventPicker, PrintControls } from "@/features/portal/event-day-controls";
import { eventOptions, ExportsList, pickEvent } from "@/features/portal/event-day-view";
import { formatEventDate, formatTime } from "@/i18n/format";
import { requirePermissionPage } from "@/lib/auth/guard";
import { hasPermission } from "@/lib/permissions";
import { listExports } from "@/lib/volunteer/exports";
import { getRoster, rosterEvents } from "@/lib/volunteer/roster";
import { rowNote, shiftLabels } from "@/lib/volunteer/roster-files";
import { PRINTED } from "@/lib/volunteer/roster-rules";

export const metadata: Metadata = { title: "Print roster" };

/*
 * /staff/volunteers/print (slice 6.7, spec §15): a print-optimized roster
 * with a check-in box per person, and the same as a PDF. Needs
 * rosters.export; email and phone only with volunteers.contact too.
 * Printing and every PDF are audited (the button records the print).
 */
export default async function PrintRosterPage({ searchParams }: { searchParams: Promise<{ event?: string; shift?: string }> }) {
  const { staff } = await requirePermissionPage("rosters.export", "/staff/volunteers/print");
  const t = await getTranslations("Staff.volunteers");
  const params = await searchParams;
  const now = new Date();
  const events = await rosterEvents(now);
  const eventId = pickEvent(events, params.event, now);
  const withContact = hasPermission(staff, "volunteers.contact");
  const roster = eventId ? await getRoster(eventId, { shiftId: params.shift ?? null, status: null, withContact }) : null;
  const shiftId = roster?.event.shifts.some((s) => s.id === params.shift) ? params.shift! : null;
  const rows = roster?.rows.filter((r) => PRINTED.includes(r.status)) ?? [];
  const files = eventId ? await listExports(eventId, now) : [];

  return (
    <PortalPage title={t("day.print.title")} lead={t("day.print.lead")}>
      {!roster ? (
        <p className="m-0 text-ink-soft">{t("noEvents")}</p>
      ) : (
        <>
          <EventPicker events={await eventOptions(events, now)} eventId={roster.event.id} path="/staff/volunteers/print" />
          <PrintControls eventId={roster.event.id} shiftId={shiftId} />
          {withContact ? <Alert tone="warning">{t("day.print.withContact")}</Alert> : null}
          <div className="flex flex-col gap-1">
            <Heading level={2} size="2xl">
              {roster.event.title}
              {shiftId ? ` · ${roster.event.shifts.find((s) => s.id === shiftId)?.label}` : null}
            </Heading>
            <p className="m-0 text-ink-soft">
              {t("day.print.when", { date: formatEventDate(new Date(roster.event.startsAt), "en-US", now), time: formatTime(new Date(roster.event.startsAt), "en-US") })}
              {" · "}
              {t("day.print.meta", { date: formatEventDate(now, "en-US", now), count: rows.length })}
            </p>
          </div>
          {rows.length ? (
            <Table caption={t("day.print.caption", { event: roster.event.title })} hideCaption>
              <TableHead>
                <tr>
                  <Th>{t("day.print.checkIn")}</Th>
                  <Th>{t("columns.name")}</Th>
                  <Th>{t("columns.shifts")}</Th>
                  <Th>{t("columns.agreement")}</Th>
                  {withContact ? <Th>{t("columns.contact")}</Th> : null}
                </tr>
              </TableHead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="break-inside-avoid">
                    <Td>
                      <span aria-hidden="true" className="inline-block size-5 rounded-sm border-2 border-ink" />
                    </Td>
                    <Td>
                      <span className="flex flex-col">
                        <span className="font-semibold text-ink">{row.name}</span>
                        {rowNote(row, t) ? <span className="text-sm text-ink-soft">{rowNote(row, t)}</span> : null}
                      </span>
                    </Td>
                    <Td>{shiftLabels(row, roster, t("noShift"))}</Td>
                    <Td>{t(`agreement.${row.agreement}`)}</Td>
                    {withContact ? (
                      <Td>
                        <span className="flex flex-col text-sm">
                          {row.isMinor && (row.contact?.email || row.contact?.phone) ? <span className="text-ink-soft">{t("guardianContact")}</span> : null}
                          {row.contact?.email ? <span>{row.contact.email}</span> : null}
                          {row.contact?.phone ? <span>{row.contact.phone}</span> : null}
                        </span>
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <p className="m-0 text-ink-soft">{t("day.print.empty")}</p>
          )}
          <ExportsList files={files} canContact={withContact} now={now} />
        </>
      )}
    </PortalPage>
  );
}
