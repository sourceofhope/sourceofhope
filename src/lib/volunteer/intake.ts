import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db/client";
import { intervalToHours } from "@/lib/db/public-events";
import { sendEmail } from "@/lib/email/send";
import { FinishRsvpEmail } from "@/lib/email/templates/volunteer";
import { getOrder, listEventOrders, orderToIntake, syncTicketCapacity, type EventbriteOrder, type IntakeOrder } from "@/lib/events/eventbrite";
import { eventbriteConfig } from "@/lib/events/publishing";
import { issueLink } from "@/lib/links/tokens";
import { createLogger } from "@/lib/platform/log";
import { cutoffAt, linkExpiresAt } from "./cutoff";
import { activeCount, pendingPeople, remainingCapacity } from "./intake-rules";
import { cutoffText, eventLine, loadParty } from "./signup-emails";

/*
 * Eventbrite intake (slice 6.5, 02 §5.6, ADR-0006). Eventbrite only lists;
 * an RSVP becomes an unfinished party here and the buyer is emailed a
 * `finish` link to choose shifts, name their group and sign. Orders are
 * recorded once (eventbrite_orders), so the daily job and the webhook
 * can both run without importing anything twice. A cancellation on
 * Eventbrite becomes a note for staff and never cancels anything here.
 */

const log = createLogger("volunteer.intake");

type Fetcher = typeof fetch;

type ListedEvent = { id: string; externalId: string; startsAt: string; endsAt: string; cutoffOffset: string };

/** Our events listed on Eventbrite that haven't ended. */
async function listedEvents(now: Date): Promise<ListedEvent[]> {
  const { data, error } = await db()
    .from("event_publications")
    .select("external_id, events!inner (id, starts_at, ends_at, cutoff_offset, status, ownership)")
    .eq("platform", "eventbrite")
    .in("status", ["published", "needs_update"])
    .not("external_id", "is", null)
    .eq("events.status", "published")
    .eq("events.ownership", "tsoh")
    .gte("events.ends_at", now.toISOString());
  if (error) throw new Error(`eventbrite events: ${error.message}`);
  return (data ?? []).map((row) => {
    const e = row.events as unknown as { id: string; starts_at: string; ends_at: string; cutoff_offset: string };
    return { id: e.id, externalId: row.external_id as string, startsAt: e.starts_at, endsAt: e.ends_at, cutoffOffset: e.cutoff_offset };
  });
}

/** The RSVP's finish link: choose shifts, name the group, sign (expires at the cutoff). */
export async function sendFinishEmail(partyId: string): Promise<void> {
  const party = await loadParty(partyId);
  const registrant = party.volunteer_registrations.find((r) => r.person?.id === party.registrant_person_id);
  if (!registrant?.person?.email) return;
  const { data: extra } = await db().from("volunteer_parties").select("intake_party_size").eq("id", partyId).single();
  const event = party.events;
  const timing = { startsAt: new Date(event.starts_at), endsAt: new Date(event.ends_at), cutoffOffsetHours: intervalToHours(event.cutoff_offset) };
  const url = await issueLink({ purpose: "finish", subjectType: "party", subjectId: partyId, expiresAt: linkExpiresAt("finish", { issuedAt: new Date(), event: timing }) });
  const line = eventLine(event);
  await sendEmail({
    to: registrant.person.email,
    subject: `Finish your sign-up: ${line.title}`,
    tag: "volunteer-finish",
    body: FinishRsvpEmail({ firstName: registrant.person.first_name, event: line, partySize: extra?.intake_party_size ?? 1, url, cutoff: cutoffText(event) }),
  });
}

type Outcome = "imported" | "already_registered" | "past_cutoff" | "unavailable" | "known" | "cancelled" | "skipped";

/** Import one order, or note its cancellation. Safe to repeat. */
async function processOrder(eventId: string, intake: IntakeOrder, known: { cancelled_at: string | null } | undefined, now: Date): Promise<{ outcome: Outcome; reviews: number }> {
  if (known) {
    if (intake.cancelled && !known.cancelled_at) {
      await db().from("eventbrite_orders").update({ cancelled_at: now.toISOString() }).eq("order_id", intake.orderId);
      return { outcome: "cancelled", reviews: 0 };
    }
    return { outcome: "known", reviews: 0 };
  }
  // Cancelled before we ever saw it: nothing to import or tell anyone.
  if (intake.cancelled) return { outcome: "skipped", reviews: 0 };

  const { data, error } = await db().rpc("import_eventbrite_order", {
    p: {
      event_id: eventId,
      order_id: intake.orderId,
      ticket_count: intake.ticketCount,
      buyer: { first_name: intake.buyer.firstName, last_name: intake.buyer.lastName, email: intake.buyer.email, attendee_id: intake.buyer.attendeeId ?? "" },
      attendees: intake.attendees.map((a) => ({ attendee_id: a.attendeeId, first_name: a.firstName, last_name: a.lastName, email: a.email })),
    },
  });
  if (error) throw new Error(`import order ${intake.orderId}: ${error.message}`);
  const result = data as { status: Outcome; party_id?: string; reviews?: number };
  if (result.status === "imported" && result.party_id) {
    try {
      await sendFinishEmail(result.party_id);
    } catch (emailError) {
      // The party stands; the daily reminders send the finish link again.
      log.error("finish email failed", { error: emailError });
    }
  }
  return { outcome: result.status, reviews: result.reviews ?? 0 };
}

async function knownOrders(eventId: string): Promise<Map<string, { cancelled_at: string | null }>> {
  const { data, error } = await db().from("eventbrite_orders").select("order_id, cancelled_at").eq("event_id", eventId);
  if (error) throw new Error(`known orders: ${error.message}`);
  return new Map((data ?? []).map((o) => [o.order_id, { cancelled_at: o.cancelled_at }]));
}

/** The `eventbrite-intake` job (daily; the webhook brings orders sooner): import new RSVPs, note cancellations, then resync capacity. */
export async function runEventbriteIntake(now = new Date(), fetcher: Fetcher = fetch) {
  const config = eventbriteConfig();
  if (!config) return { skipped: "not_connected" };
  const totals = { events: 0, imported: 0, alreadyRegistered: 0, cancellations: 0, reviews: 0 };
  for (const event of await listedEvents(now)) {
    totals.events++;
    const known = await knownOrders(event.id);
    let changed = false;
    for (const order of await listEventOrders(config, event.externalId, fetcher)) {
      const { outcome, reviews } = await processOrder(event.id, orderToIntake(order), known.get(order.id), now);
      if (outcome === "imported") {
        totals.imported++;
        changed = true;
      }
      if (outcome === "already_registered") totals.alreadyRegistered++;
      if (outcome === "cancelled") totals.cancellations++;
      totals.reviews += reviews;
    }
    if (changed) await syncEventCapacity(event.id, now, fetcher);
  }
  return totals;
}

/**
 * An Eventbrite webhook names an order by its API URL. We fetch the order
 * ourselves with our token, and import it only if it belongs to one of
 * our listed events, so a forged call can't inject anything.
 */
export async function importWebhookOrder(orderId: string, now = new Date(), fetcher: Fetcher = fetch): Promise<Outcome | "unknown_event" | "not_connected"> {
  const config = eventbriteConfig();
  if (!config) return "not_connected";
  const order: EventbriteOrder = await getOrder(config, orderId, fetcher);
  const event = (await listedEvents(now)).find((e) => e.externalId === order.event_id);
  if (!event) return "unknown_event";
  const known = await knownOrders(event.id);
  const { outcome } = await processOrder(event.id, orderToIntake(order), known.get(order.id), now);
  if (outcome === "imported") await syncEventCapacity(event.id, now, fetcher);
  return outcome;
}

/** Keep the Eventbrite RSVP ticket at our remaining capacity (02 §5.6). */
export async function syncEventCapacity(eventId: string, now = new Date(), fetcher: Fetcher = fetch): Promise<{ remaining: number; quantityTotal: number; changed: boolean } | null> {
  const config = eventbriteConfig();
  if (!config) return null;
  const event = (await listedEvents(now)).find((e) => e.id === eventId);
  if (!event) return null;
  const [{ data: shifts }, { data: taken }, { data: intake }] = await Promise.all([
    db().from("event_shifts").select("id, capacity").eq("event_id", eventId),
    db().rpc("shift_spots_taken", { p_event_ids: [eventId] }),
    db().from("volunteer_parties").select("intake_party_size, volunteer_registrations (status)").eq("event_id", eventId).eq("source", "eventbrite_intake").is("intake_finished_at", null),
  ]);
  const takenBy = new Map((taken ?? []).map((t) => [t.shift_id, t.taken]));
  const pending = pendingPeople(
    (intake ?? []).map((p) => ({ partySize: p.intake_party_size, activePeople: activeCount((p.volunteer_registrations as { status: string }[]).map((r) => r.status)) })),
  );
  const closed = now >= cutoffAt({ startsAt: new Date(event.startsAt), cutoffOffsetHours: intervalToHours(event.cutoffOffset) });
  const remaining = remainingCapacity(
    (shifts ?? []).map((s) => ({ capacity: s.capacity, taken: takenBy.get(s.id) ?? 0 })),
    pending,
    closed,
  );
  const result = await syncTicketCapacity(config, event.externalId, remaining, fetcher);
  return { remaining, ...result };
}

/** The `eventbrite-capacity` job (daily): every listed event, so nothing drifts between changes. */
export async function runEventbriteCapacity(now = new Date(), fetcher: Fetcher = fetch) {
  if (!eventbriteConfig()) return { skipped: "not_connected" };
  let synced = 0;
  let changed = 0;
  const failed: string[] = [];
  for (const event of await listedEvents(now)) {
    try {
      const result = await syncEventCapacity(event.id, now, fetcher);
      if (result) synced++;
      if (result?.changed) changed++;
    } catch (error) {
      // One event's failure shouldn't stop the rest; the run still reports it.
      log.error("capacity sync failed", { event: event.id, error });
      failed.push(event.id);
    }
  }
  if (failed.length) throw new Error(`capacity sync failed for ${failed.length} event(s)`);
  return { synced, changed };
}

/**
 * After a registration change, resync that event's Eventbrite capacity
 * once the response has gone out. Best effort: the daily job catches
 * anything this misses.
 */
export function syncCapacityLater(subject: { partyId: string } | { registrationId: string }): void {
  if (!eventbriteConfig()) return;
  after(async () => {
    try {
      const { data } =
        "partyId" in subject
          ? await db().from("volunteer_parties").select("event_id").eq("id", subject.partyId).maybeSingle()
          : await db().from("volunteer_registrations").select("event_id").eq("id", subject.registrationId).maybeSingle();
      if (data) await syncEventCapacity(data.event_id);
    } catch (error) {
      log.error("capacity sync after change failed", { error });
    }
  });
}
