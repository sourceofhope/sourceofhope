import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Heading } from "@/components/ui/heading";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { EventWorkspace, openEventTab } from "@/features/portal/event-workspace";
import { HandledButton, IntakeReviewActions } from "@/features/portal/intake-controls";
import { RosterFilters, RosterRowActions } from "@/features/portal/roster-controls";
import { formatEventDate, formatTime } from "@/i18n/format";
import { tabHref } from "@/lib/events/workspace-rules";
import { hasPermission } from "@/lib/permissions";
import { getRoster } from "@/lib/volunteer/roster";
import { parseStatusFilter, rosterActions, STATUS_FILTERS } from "@/lib/volunteer/roster-rules";
import { intakeQueue, type IntakePerson } from "@/lib/volunteer/staff-ops";

export const metadata: Metadata = { title: "Attendees" };

const STATUS_TONE = {
  incomplete: "warning",
  awaiting_agreement: "warning",
  confirmed: "success",
  removed_at_cutoff: "danger",
  cancelled: "neutral",
  checked_in: "success",
  no_show: "neutral",
} as const;
const AGREEMENT_TONE = { on_file: "success", pending: "info", declined: "danger", none: "warning" } as const;

/*
 * /staff/events/:id/attendees (slice 6.6, spec §15; design review
 * 2026-12-12): the event's roster, filtered by shift and status, then any
 * Eventbrite matches and cancellations for this event to deal with.
 * Contact details only with volunteers.contact; each action button only
 * with the toggle its action checks again.
 */
export default async function AttendeesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ shift?: string; status?: string }> }) {
  const { id } = await params;
  const session = await openEventTab(id, "attendees");
  const { staff } = session;
  const t = await getTranslations("Staff.volunteers");
  const ti = await getTranslations("Staff.volunteers.intake");
  const query = await searchParams;
  const now = new Date();
  const status = parseStatusFilter(query.status);
  const withContact = hasPermission(staff, "volunteers.contact");
  const canManage = hasPermission(staff, "volunteers.manage");
  const canAgreements = hasPermission(staff, "agreements.manage");
  const roster = await getRoster(id, { shiftId: query.shift ?? null, status, withContact });
  const shiftId = roster?.event.shifts.some((s) => s.id === query.shift) ? query.shift! : null;
  const queue = canManage ? await intakeQueue({ withContact, eventId: id }) : null;

  const when = (iso: string) => `${formatEventDate(new Date(iso), "en-US", now)} · ${formatTime(new Date(iso), "en-US")}`;
  const person = (p: IntakePerson) => (
    <span className="flex flex-col gap-0.5">
      <span className="font-semibold text-ink">{p.name}</span>
      {p.email ? <span className="text-sm">{p.email}</span> : null}
      <span className="text-sm text-ink-soft">{ti("upcoming", { count: p.upcoming })}</span>
    </span>
  );

  return (
    <EventWorkspace session={session} current="attendees">
      {!roster ? (
        <p className="m-0 text-ink-soft">{t("noRoster")}</p>
      ) : (
        <>
          <RosterFilters
            path={tabHref(id, "attendees")}
            shifts={roster.event.shifts.map((s) => ({ value: s.id, label: `${s.label} · ${formatTime(new Date(s.startsAt), "en-US")}` }))}
            shiftId={shiftId}
            status={status}
            statuses={STATUS_FILTERS.map((s) => ({ value: s, label: t(`statusFilter.${s}`) }))}
          />
          <p className="m-0 text-ink-soft" aria-live="polite">
            {t(now < new Date(roster.event.cutoffAt) ? "summary" : "summaryClosed", { count: roster.rows.length, cutoff: when(roster.event.cutoffAt) })}
          </p>
          {roster.rows.length ? (
            <Table caption={t("caption", { event: roster.event.title })} hideCaption>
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
                  const allowed = rosterActions(row.status, now < new Date(roster.event.cutoffAt));
                  const shifts = row.shiftIds.map((sid) => roster.event.shifts.find((s) => s.id === sid)?.label).filter(Boolean);
                  return (
                    <tr key={row.id}>
                      <Td>
                        <span className="flex flex-col gap-1">
                          <span className="font-semibold text-ink">{row.name}</span>
                          <span className="text-sm text-ink-soft">{row.isRegistrant ? t("registrant") : t("partyOf", { name: row.registrantName })}</span>
                          <span className="flex flex-wrap gap-1">
                            {row.isMinor ? <Badge tone="info">{t("minor")}</Badge> : null}
                            {row.unfinishedRsvp ? <Badge tone="neutral">{t("rsvp")}</Badge> : null}
                          </span>
                          {row.exceptionReason ? <span className="text-sm text-ink-soft">{t("exception", { reason: row.exceptionReason })}</span> : null}
                          {row.answers ? (
                            <dl className="m-0 mt-1 flex flex-col gap-0.5 text-sm">
                              {roster.event.questions
                                .filter((q) => row.answers?.[q.id])
                                .map((q) => (
                                  <div key={q.id} className="flex flex-wrap gap-x-1">
                                    <dt className="text-ink-soft">{q.label}:</dt>
                                    <dd className="m-0 text-ink">{row.answers![q.id]}</dd>
                                  </div>
                                ))}
                            </dl>
                          ) : null}
                        </span>
                      </Td>
                      <Td>{shifts.length ? shifts.join(", ") : <span className="text-ink-soft">{t("noShift")}</span>}</Td>
                      <Td>
                        <Badge tone={STATUS_TONE[row.status]}>{t(`status.${row.status}`)}</Badge>
                      </Td>
                      <Td>
                        <Badge tone={AGREEMENT_TONE[row.agreement]}>{t(`agreement.${row.agreement}`)}</Badge>
                      </Td>
                      {withContact ? (
                        <Td>
                          <span className="flex flex-col gap-0.5 text-sm">
                            {row.isMinor && (row.contact?.email || row.contact?.phone) ? <span className="text-ink-soft">{t("guardianContact")}</span> : null}
                            {row.contact?.email ? <span>{row.contact.email}</span> : null}
                            {row.contact?.phone ? <span>{row.contact.phone}</span> : null}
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

      {queue && (queue.reviews.length || queue.cancelled.length) ? (
        <>
          {queue.reviews.length ? (
            <section aria-labelledby="matches" className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <Heading level={2} size="xl" id="matches">
                  {ti("reviewsTitle")}
                </Heading>
                <p className="m-0 text-ink-soft">{ti("reviewsLead")}</p>
              </div>
              <ul className="m-0 flex list-none flex-col gap-4 p-0">
                {queue.reviews.map((review) => (
                  <li key={review.id} className="flex flex-col gap-4 rounded-lg border border-line p-4">
                    {review.orderId ? <p className="m-0 text-sm text-ink-soft">{ti("orderOnly", { order: review.orderId })}</p> : null}
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="flex flex-col gap-2">
                        <p className="m-0 text-sm font-semibold text-muted">{ti("imported")}</p>
                        {review.person ? person(review.person) : null}
                      </div>
                      <div className="flex flex-col gap-2">
                        <p className="m-0 text-sm font-semibold text-muted">{ti("onFile")}</p>
                        <ul className="m-0 flex list-none flex-col gap-3 p-0">
                          {review.candidates.map((c) => (
                            <li key={c.id}>{person(c)}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <IntakeReviewActions reviewId={review.id} candidates={review.candidates.map((c) => ({ id: c.id, name: c.name }))} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {queue.cancelled.length ? (
            <section aria-labelledby="cancelled" className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <Heading level={2} size="xl" id="cancelled">
                  {ti("cancelledTitle")}
                </Heading>
                <p className="m-0 text-ink-soft">{ti("cancelledLead")}</p>
              </div>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {queue.cancelled.map((order) => (
                  <li key={order.orderId} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line p-4">
                    <span className="flex flex-col gap-1">
                      <span className="font-semibold text-ink">{ti("cancelledRowOnly", { order: order.orderId, tickets: order.ticketCount })}</span>
                      {order.registrantName ? <span className="text-sm text-ink-soft">{ti("cancelledWho", { name: order.registrantName, count: order.stillActive })}</span> : null}
                    </span>
                    <HandledButton orderId={order.orderId} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </EventWorkspace>
  );
}
