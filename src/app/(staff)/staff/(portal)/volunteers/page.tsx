import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import {
  RosterFilters,
  RosterRowActions,
} from "@/features/portal/roster-controls";
import { formatEventDate, formatTime } from "@/i18n/format";
import { requireAnyPermissionPage } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { hasPermission } from "@/lib/permissions";
import { defaultEvent, getRoster, rosterEvents } from "@/lib/volunteer/roster";
import {
  parseStatusFilter,
  rosterActions,
  STATUS_FILTERS,
} from "@/lib/volunteer/roster-rules";

export const metadata: Metadata = { title: "Volunteers" };

const STATUS_TONE = {
  incomplete: "warning",
  awaiting_agreement: "warning",
  confirmed: "success",
  removed_at_cutoff: "danger",
  cancelled: "neutral",
  checked_in: "success",
  no_show: "neutral",
} as const;
const AGREEMENT_TONE = {
  on_file: "success",
  pending: "info",
  declined: "danger",
  none: "warning",
} as const;

/*
 * /staff/volunteers (slice 6.6, spec §15): pick an event, filter by shift
 * and status, then the roster. Contact details only with volunteers.contact;
 * each action button only with the toggle its action checks again.
 */
export default async function VolunteersPage({
  searchParams,
}: {
  searchParams: Promise<{ event?: string; shift?: string; status?: string }>;
}) {
  const { staff } = await requireAnyPermissionPage(
    ["volunteers.manage", "agreements.manage"],
    "/staff/volunteers",
  );
  const t = await getTranslations("Staff.volunteers");
  const params = await searchParams;
  const now = new Date();
  const events = await rosterEvents(now);
  const eventId = events.some((e) => e.id === params.event)
    ? params.event!
    : defaultEvent(events, now);
  const status = parseStatusFilter(params.status);
  const withContact = hasPermission(staff, "volunteers.contact");
  const canManage = hasPermission(staff, "volunteers.manage");
  const canAgreements = hasPermission(staff, "agreements.manage");
  const canExport = hasPermission(staff, "rosters.export");
  const roster = eventId
    ? await getRoster(eventId, {
        shiftId: params.shift ?? null,
        status,
        withContact,
      })
    : null;
  const shiftId = roster?.event.shifts.some((s) => s.id === params.shift)
    ? params.shift!
    : null;
  const openReviews = canManage
    ? ((
        await db()
          .from("intake_review")
          .select("id", { count: "exact", head: true })
          .eq("status", "open")
      ).count ?? 0)
    : null;

  const when = (iso: string) => {
    const d = new Date(iso);
    return `${formatEventDate(d, "en-US", now)} · ${formatTime(d, "en-US")}`;
  };

  return (
    <PortalPage
      title={t("title")}
      lead={t("lead")}
      actions={
        <>
          {canManage && eventId ? (
            <LinkButton
              href={`/staff/volunteers/check-in?event=${eventId}`}
              variant="secondary"
              size="sm"
            >
              {t("day.links.checkIn")}
            </LinkButton>
          ) : null}
          {canExport && eventId ? (
            <LinkButton
              href={`/staff/volunteers/print?event=${eventId}${params.shift ? `&shift=${params.shift}` : ""}`}
              variant="secondary"
              size="sm"
            >
              {t("day.links.print")}
            </LinkButton>
          ) : null}
          {canManage && eventId ? (
            <LinkButton
              href={`/staff/volunteers/closeout?event=${eventId}`}
              variant="secondary"
              size="sm"
            >
              {t("day.links.closeout")}
            </LinkButton>
          ) : null}
          {openReviews !== null ? (
            <TextLink href="/staff/volunteers/intake">
              {t("intakeLink", { count: openReviews })}
            </TextLink>
          ) : null}
        </>
      }
    >
      {!roster ? (
        <p className="m-0 text-ink-soft">{t("noEvents")}</p>
      ) : (
        <>
          <RosterFilters
            events={events.map((e) => ({
              value: e.id,
              label: t("filters.eventOption", {
                title: e.title,
                date: formatEventDate(new Date(e.startsAt), "en-US", now),
              }),
            }))}
            shifts={roster.event.shifts.map((s) => ({
              value: s.id,
              label: `${s.label} · ${formatTime(new Date(s.startsAt), "en-US")}`,
            }))}
            eventId={roster.event.id}
            shiftId={shiftId}
            status={status}
            statuses={STATUS_FILTERS.map((s) => ({
              value: s,
              label: t(`statusFilter.${s}`),
            }))}
          />
          <p className="m-0 text-ink-soft" aria-live="polite">
            {t(
              now < new Date(roster.event.cutoffAt)
                ? "summary"
                : "summaryClosed",
              {
                count: roster.rows.length,
                cutoff: when(roster.event.cutoffAt),
              },
            )}
          </p>
          {roster.rows.length ? (
            <Table
              caption={t("caption", { event: roster.event.title })}
              hideCaption
            >
              <TableHead>
                <tr>
                  <Th>{t("columns.name")}</Th>
                  <Th>{t("columns.shifts")}</Th>
                  <Th>{t("columns.status")}</Th>
                  <Th>{t("columns.agreement")}</Th>
                  {withContact ? <Th>{t("columns.contact")}</Th> : null}
                  <Th>{t("columns.actions")}</Th>
                </tr>
              </TableHead>
              <tbody>
                {roster.rows.map((row) => {
                  const allowed = rosterActions(
                    row.status,
                    now < new Date(roster.event.cutoffAt),
                  );
                  const shifts = row.shiftIds
                    .map(
                      (id) =>
                        roster.event.shifts.find((s) => s.id === id)?.label,
                    )
                    .filter(Boolean);
                  return (
                    <tr key={row.id}>
                      <Td>
                        <span className="flex flex-col gap-1">
                          <span className="font-semibold text-ink">
                            {row.name}
                          </span>
                          <span className="text-sm text-ink-soft">
                            {row.isRegistrant
                              ? t("registrant")
                              : t("partyOf", { name: row.registrantName })}
                          </span>
                          <span className="flex flex-wrap gap-1">
                            {row.isMinor ? (
                              <Badge tone="info">{t("minor")}</Badge>
                            ) : null}
                            {row.unfinishedRsvp ? (
                              <Badge tone="neutral">{t("rsvp")}</Badge>
                            ) : null}
                          </span>
                          {row.exceptionReason ? (
                            <span className="text-sm text-ink-soft">
                              {t("exception", { reason: row.exceptionReason })}
                            </span>
                          ) : null}
                        </span>
                      </Td>
                      <Td>
                        {shifts.length ? (
                          shifts.join(", ")
                        ) : (
                          <span className="text-ink-soft">{t("noShift")}</span>
                        )}
                      </Td>
                      <Td>
                        <Badge tone={STATUS_TONE[row.status]}>
                          {t(`status.${row.status}`)}
                        </Badge>
                      </Td>
                      <Td>
                        <Badge tone={AGREEMENT_TONE[row.agreement]}>
                          {t(`agreement.${row.agreement}`)}
                        </Badge>
                      </Td>
                      {withContact ? (
                        <Td>
                          <span className="flex flex-col gap-0.5 text-sm">
                            {row.isMinor &&
                            (row.contact?.email || row.contact?.phone) ? (
                              <span className="text-ink-soft">
                                {t("guardianContact")}
                              </span>
                            ) : null}
                            {row.contact?.email ? (
                              <span>{row.contact.email}</span>
                            ) : null}
                            {row.contact?.phone ? (
                              <span>{row.contact.phone}</span>
                            ) : null}
                          </span>
                        </Td>
                      ) : null}
                      <Td>
                        <RosterRowActions
                          registrationId={row.id}
                          name={row.name}
                          resend={canAgreements && allowed.resend}
                          cancel={canManage && allowed.cancel}
                          restore={canAgreements && allowed.restore}
                        />
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : (
            <p className="m-0 text-ink-soft">{t("empty")}</p>
          )}
        </>
      )}
    </PortalPage>
  );
}
