/*
 * Eventbrite adapter (slice 5.4, 02 §6): create, update, publish and
 * unpublish an event with one free RSVP ticket. The organization's private
 * token stays on the server. The description links back to our sign-up,
 * where volunteers register and sign agreements; Eventbrite only lists.
 */

const API = "https://www.eventbriteapi.com/v3";

export type EventbriteConfig = { token: string; organizationId: string };

export type EventbriteListing = {
  externalId: string | null;
  title: string;
  summary: string;
  descriptionHtml: string;
  startUtc: string;
  endUtc: string;
  timezone: string;
  venueName: string | null;
  address: string | null;
  capacity: number;
  /** Our sign-up cutoff: Eventbrite stops RSVPs then by itself, without waiting for a job. */
  salesEndUtc: string | null;
};

export class EventbriteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "EventbriteError";
  }
}

type Fetcher = typeof fetch;

async function call<T>(config: EventbriteConfig, path: string, body: unknown, fetcher: Fetcher, method: "GET" | "POST" = "POST"): Promise<T> {
  const response = await fetcher(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    let detail = "";
    try {
      const data = (await response.json()) as { error_description?: string; error?: string };
      detail = data.error_description ?? data.error ?? "";
    } catch {
      // Keep the status alone.
    }
    throw new EventbriteError(`Eventbrite ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
  }
  return (await response.json()) as T;
}

/** Eventbrite wants times without milliseconds: "2026-12-25T15:00:00Z". */
export function eventbriteTime(iso: string): string {
  return new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function eventBody(listing: EventbriteListing, venueId: string | null) {
  return {
    event: {
      name: { html: listing.title },
      summary: listing.summary.slice(0, 140),
      description: { html: listing.descriptionHtml },
      start: { timezone: listing.timezone, utc: eventbriteTime(listing.startUtc) },
      end: { timezone: listing.timezone, utc: eventbriteTime(listing.endUtc) },
      currency: "USD",
      online_event: false,
      listed: true,
      ...(venueId ? { venue_id: venueId } : {}),
    },
  };
}

/**
 * Create or update the listing, keep one free RSVP ticket, and publish it.
 * Returns Eventbrite's id and public URL.
 */
export async function publishToEventbrite(config: EventbriteConfig, listing: EventbriteListing, fetcher: Fetcher = fetch): Promise<{ id: string; url: string }> {
  let venueId: string | null = null;
  if (listing.address) {
    const venue = await call<{ id: string }>(
      config,
      `/organizations/${config.organizationId}/venues/`,
      { venue: { name: listing.venueName ?? listing.address, address: { address_1: listing.address, country: "US" } } },
      fetcher,
    );
    venueId = venue.id;
  }

  const salesEnd = listing.salesEndUtc ? { sales_end: eventbriteTime(listing.salesEndUtc) } : {};
  let event: { id: string; url: string };
  if (listing.externalId) {
    event = await call(config, `/events/${listing.externalId}/`, eventBody(listing, venueId), fetcher);
    // The date or cutoff may have moved: keep the RSVP ticket's sales end with it.
    if (listing.salesEndUtc) {
      const data: { ticket_classes?: { id: string }[] } = await call(config, `/events/${event.id}/ticket_classes/`, undefined, fetcher, "GET");
      const ticket = data.ticket_classes?.[0];
      if (ticket) await call(config, `/events/${event.id}/ticket_classes/${ticket.id}/`, { ticket_class: salesEnd }, fetcher);
    }
  } else {
    event = await call(config, `/organizations/${config.organizationId}/events/`, eventBody(listing, venueId), fetcher);
    await call(config, `/events/${event.id}/ticket_classes/`, { ticket_class: { name: "RSVP", free: true, quantity_total: Math.max(1, listing.capacity), ...salesEnd } }, fetcher);
  }
  await call(config, `/events/${event.id}/publish/`, undefined, fetcher);
  return { id: event.id, url: event.url };
}

export async function unpublishFromEventbrite(config: EventbriteConfig, externalId: string, fetcher: Fetcher = fetch): Promise<void> {
  await call(config, `/events/${externalId}/unpublish/`, undefined, fetcher);
}

/** The Eventbrite description: the summary, details, and the one place to sign up (ours). */
export function eventbriteDescription(parts: { summary: string; description: string; signUpUrl: string | null; detailsUrl: string }): string {
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paragraphs = [parts.summary, parts.description].filter(Boolean).flatMap((text) => text.split(/\n\s*\n/)).map((p) => `<p>${escape(p.trim())}</p>`);
  const link = parts.signUpUrl
    ? `<p><strong>Volunteers:</strong> sign up and sign the volunteer agreement at <a href="${escape(parts.signUpUrl)}">${escape(parts.signUpUrl)}</a>. An RSVP here doesn't reserve a shift.</p>`
    : `<p>Details: <a href="${escape(parts.detailsUrl)}">${escape(parts.detailsUrl)}</a></p>`;
  return [...paragraphs, link].join("");
}

/* ---- Intake (slice 6.5, 02 §5.6) ---------------------------------------- */

type EventbriteAttendee = {
  id: string;
  cancelled?: boolean;
  refunded?: boolean;
  status?: string;
  profile?: { first_name?: string; last_name?: string; email?: string };
};

export type EventbriteOrder = {
  id: string;
  event_id: string;
  status?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  attendees?: EventbriteAttendee[];
};

/** One order, ready for import_eventbrite_order. */
export type IntakeOrder = {
  orderId: string;
  eventbriteEventId: string;
  /** Tickets still active on the order: the party size the registrant fills in. */
  ticketCount: number;
  buyer: { firstName: string; lastName: string; email: string; attendeeId: string | null };
  /** Other people named on the order. Unnamed tickets are counted, not listed. */
  attendees: { attendeeId: string; firstName: string; lastName: string; email: string }[];
  /** Cancelled or refunded on Eventbrite: a note for staff, never a cancellation here. */
  cancelled: boolean;
};

const clean = (value: string | undefined) => (value ?? "").trim();
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
// Eventbrite's stand-in when it doesn't ask each guest for their name.
const PLACEHOLDER = /^info requested$/i;

/**
 * Map an Eventbrite order to intake. When Eventbrite doesn't collect each
 * guest's details it copies the buyer's onto every ticket; those tickets
 * count toward the party size but aren't people yet. A guest's email is
 * kept only if it isn't the buyer's, so two people never share a record.
 */
export function orderToIntake(order: EventbriteOrder): IntakeOrder {
  const buyer = { firstName: clean(order.first_name), lastName: clean(order.last_name), email: clean(order.email) };
  const active = (order.attendees ?? []).filter((a) => !a.cancelled && !a.refunded && a.status !== "Not Attending");
  const looksLikeBuyer = (a: EventbriteAttendee) => same(clean(a.profile?.first_name), buyer.firstName) && same(clean(a.profile?.last_name), buyer.lastName);
  const own = active.find(looksLikeBuyer) ?? null;
  const attendees = active
    .filter((a) => a !== own && !looksLikeBuyer(a))
    .map((a) => ({ attendeeId: a.id, firstName: clean(a.profile?.first_name), lastName: clean(a.profile?.last_name), email: clean(a.profile?.email) }))
    .filter((a) => a.firstName && a.lastName && !PLACEHOLDER.test(a.firstName) && !PLACEHOLDER.test(`${a.firstName} ${a.lastName}`))
    .map((a) => ({ ...a, email: same(a.email, buyer.email) ? "" : a.email }));
  const status = (order.status ?? "").toLowerCase();
  return {
    orderId: order.id,
    eventbriteEventId: order.event_id,
    ticketCount: active.length,
    buyer: { ...buyer, attendeeId: own?.id ?? null },
    attendees,
    cancelled: status === "refunded" || status === "cancelled" || status === "deleted" || active.length === 0,
  };
}

/** Every order on an event, with its attendees, following Eventbrite's continuation pages. */
export async function listEventOrders(config: EventbriteConfig, eventId: string, fetcher: Fetcher = fetch): Promise<EventbriteOrder[]> {
  const orders: EventbriteOrder[] = [];
  let continuation: string | null = null;
  for (let page = 0; page < 50; page++) {
    const query = new URLSearchParams({ expand: "attendees" });
    if (continuation) query.set("continuation", continuation);
    const data: { orders?: EventbriteOrder[]; pagination?: { has_more_items?: boolean; continuation?: string } } = await call(config, `/events/${eventId}/orders/?${query}`, undefined, fetcher, "GET");
    orders.push(...(data.orders ?? []));
    continuation = data.pagination?.has_more_items ? (data.pagination.continuation ?? null) : null;
    if (!continuation) break;
  }
  return orders;
}

/** Eventbrite webhooks carry only an api_url; we accept order URLs alone and fetch them with our own token. */
export function orderIdFromWebhook(apiUrl: unknown): string | null {
  if (typeof apiUrl !== "string") return null;
  return /^https:\/\/www\.eventbriteapi\.com\/v3\/orders\/(\d{1,30})\/?$/.exec(apiUrl)?.[1] ?? null;
}

export async function getOrder(config: EventbriteConfig, orderId: string, fetcher: Fetcher = fetch): Promise<EventbriteOrder> {
  return call(config, `/orders/${orderId}/?expand=attendees`, undefined, fetcher, "GET");
}

/**
 * Keep the RSVP ticket at our remaining capacity (02 §5.6): Eventbrite's
 * quantity_total counts tickets already taken, so it becomes taken +
 * remaining. Writes only when the number changes.
 */
export async function syncTicketCapacity(config: EventbriteConfig, eventId: string, remaining: number, fetcher: Fetcher = fetch): Promise<{ quantityTotal: number; changed: boolean }> {
  const data: { ticket_classes?: { id: string; quantity_total?: number; quantity_sold?: number }[] } = await call(config, `/events/${eventId}/ticket_classes/`, undefined, fetcher, "GET");
  const ticket = data.ticket_classes?.[0];
  if (!ticket) throw new EventbriteError("Eventbrite: the event has no RSVP ticket", 404);
  const quantityTotal = Math.max((ticket.quantity_sold ?? 0) + Math.max(0, remaining), 1);
  if (ticket.quantity_total === quantityTotal) return { quantityTotal, changed: false };
  await call(config, `/events/${eventId}/ticket_classes/${ticket.id}/`, { ticket_class: { quantity_total: quantityTotal } }, fetcher);
  return { quantityTotal, changed: true };
}
