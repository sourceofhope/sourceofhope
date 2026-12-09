import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PortalPage } from "@/components/layout/portal-shell";
import { CheckInMode, EventPicker, type CheckInRow } from "@/features/portal/event-day-controls";
import { eventOptions, pickEvent } from "@/features/portal/event-day-view";
import { requirePermissionPage } from "@/lib/auth/guard";
import { checkInTimes, eventDayState } from "@/lib/volunteer/event-day";
import { getRoster, rosterEvents } from "@/lib/volunteer/roster";
import { rowNote, shiftLabels } from "@/lib/volunteer/roster-files";

export const metadata: Metadata = { title: "Check-in" };

/*
 * /staff/volunteers/check-in (slice 6.7, spec §15): on a phone or tablet at
 * the door. Everyone confirmed, a search, counts, one tap to check in and
 * five seconds to undo. Names only: check-in never needs contact details.
 * No offline mode at launch; the printed roster is the fallback.
 */
export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ event?: string }> }) {
  await requirePermissionPage("volunteers.manage", "/staff/volunteers/check-in");
  const t = await getTranslations("Staff.volunteers");
  const params = await searchParams;
  const now = new Date();
  const events = await rosterEvents(now);
  const eventId = pickEvent(events, params.event, now);
  const [roster, state] = eventId ? await Promise.all([getRoster(eventId, { status: null, withContact: false }), eventDayState(eventId)]) : [null, null];
  const expected = roster?.rows.filter((r) => r.status === "confirmed" || r.status === "checked_in") ?? [];
  const times = await checkInTimes(expected.filter((r) => r.status === "checked_in").map((r) => r.id));
  const rows: CheckInRow[] = roster
    ? expected
        .map((r) => ({
          id: r.id,
          name: r.name,
          note: rowNote(r, t),
          shifts: shiftLabels(r, roster, t("noShift")),
          status: r.status as CheckInRow["status"],
          checkedInAt: times.get(r.id)?.at ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  return (
    <PortalPage title={t("day.checkIn.title")} lead={t("day.checkIn.lead")}>
      {!roster ? (
        <p className="m-0 text-ink-soft">{t("noEvents")}</p>
      ) : (
        <>
          <EventPicker events={await eventOptions(events, now)} eventId={roster.event.id} path="/staff/volunteers/check-in" />
          <CheckInMode key={roster.event.id} rows={rows} closed={Boolean(state?.closedOutAt)} />
        </>
      )}
    </PortalPage>
  );
}
