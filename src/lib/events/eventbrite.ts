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

async function call<T>(config: EventbriteConfig, path: string, body: unknown, fetcher: Fetcher): Promise<T> {
  const response = await fetcher(`${API}${path}`, {
    method: "POST",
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

  let event: { id: string; url: string };
  if (listing.externalId) {
    event = await call(config, `/events/${listing.externalId}/`, eventBody(listing, venueId), fetcher);
  } else {
    event = await call(config, `/organizations/${config.organizationId}/events/`, eventBody(listing, venueId), fetcher);
    await call(config, `/events/${event.id}/ticket_classes/`, { ticket_class: { name: "RSVP", free: true, quantity_total: Math.max(1, listing.capacity) } }, fetcher);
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
