import { describe, expect, it } from "vitest";
import { eventbriteDescription, EventbriteError, eventbriteTime, publishToEventbrite, unpublishFromEventbrite, type EventbriteListing } from "./eventbrite";

const config = { token: "tok", organizationId: "org1" };
const listing: EventbriteListing = {
  externalId: null,
  title: "Serving Hope meal service",
  summary: "A hot meal for our neighbors.",
  descriptionHtml: "<p>Hi</p>",
  startUtc: "2026-12-25T15:00:00.000Z",
  endUtc: "2026-12-25T17:30:00.000Z",
  timezone: "America/Chicago",
  venueName: "The Source of Hope",
  address: "1108 W Parker Rd, Plano, TX",
  capacity: 30,
  salesEndUtc: "2026-12-24T15:00:00.000Z",
};

function fakeFetch(responses: Record<string, unknown>, failOn?: string) {
  const calls: { url: string; body: unknown }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    const path = url.replace("https://www.eventbriteapi.com/v3", "");
    calls.push({ url: path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (failOn && path.startsWith(failOn)) return new Response(JSON.stringify({ error_description: "Invalid venue" }), { status: 400 });
    const key = Object.keys(responses).find((k) => path.startsWith(k));
    return new Response(JSON.stringify(key ? responses[key] : {}), { status: 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("publishToEventbrite", () => {
  it("creates the venue, the event and one free RSVP ticket, then publishes", async () => {
    const { fn, calls } = fakeFetch({ "/organizations/org1/venues/": { id: "v1" }, "/organizations/org1/events/": { id: "e1", url: "https://eventbrite.com/e/e1" } });
    expect(await publishToEventbrite(config, listing, fn)).toEqual({ id: "e1", url: "https://eventbrite.com/e/e1" });
    expect(calls.map((c) => c.url)).toEqual(["/organizations/org1/venues/", "/organizations/org1/events/", "/events/e1/ticket_classes/", "/events/e1/publish/"]);
    expect(calls[1].body).toMatchObject({ event: { name: { html: listing.title }, start: { utc: "2026-12-25T15:00:00Z", timezone: "America/Chicago" }, venue_id: "v1", currency: "USD" } });
    expect(calls[2].body).toEqual({ ticket_class: { name: "RSVP", free: true, quantity_total: 30, sales_end: "2026-12-24T15:00:00Z" } });
  });

  it("updates an existing listing without adding another ticket, moving the RSVP's sales end with the cutoff", async () => {
    const { fn, calls } = fakeFetch({
      "/organizations/org1/venues/": { id: "v1" },
      "/events/e9/ticket_classes/": { id: "t1", ticket_classes: [{ id: "t1" }] },
      "/events/e9/": { id: "e9", url: "https://eventbrite.com/e/e9" },
    });
    await publishToEventbrite(config, { ...listing, externalId: "e9" }, fn);
    expect(calls.map((c) => c.url)).toEqual(["/organizations/org1/venues/", "/events/e9/", "/events/e9/ticket_classes/", "/events/e9/ticket_classes/t1/", "/events/e9/publish/"]);
    expect(calls[3].body).toEqual({ ticket_class: { sales_end: "2026-12-24T15:00:00Z" } });
  });

  it("leaves the ticket alone for an event without shifts", async () => {
    const { fn, calls } = fakeFetch({ "/organizations/org1/venues/": { id: "v1" }, "/events/e9/": { id: "e9", url: "https://eventbrite.com/e/e9" } });
    await publishToEventbrite(config, { ...listing, externalId: "e9", salesEndUtc: null }, fn);
    expect(calls.map((c) => c.url)).toEqual(["/organizations/org1/venues/", "/events/e9/", "/events/e9/publish/"]);
  });

  it("surfaces Eventbrite's error so staff see it and can retry", async () => {
    const { fn } = fakeFetch({}, "/organizations/org1/venues/");
    await expect(publishToEventbrite(config, listing, fn)).rejects.toThrow(new EventbriteError("Eventbrite 400: Invalid venue", 400));
  });

  it("unpublishes", async () => {
    const { fn, calls } = fakeFetch({});
    await unpublishFromEventbrite(config, "e1", fn);
    expect(calls[0].url).toBe("/events/e1/unpublish/");
  });
});

describe("helpers", () => {
  it("formats times without milliseconds", () => {
    expect(eventbriteTime("2026-12-25T15:00:00.000Z")).toBe("2026-12-25T15:00:00Z");
  });

  it("escapes text and always links to our sign-up", () => {
    const html = eventbriteDescription({ summary: "Food & <fun>", description: "", signUpUrl: "https://thesourceofhope.org/?action=volunteer&event=x", detailsUrl: "" });
    expect(html).toContain("<p>Food &amp; &lt;fun&gt;</p>");
    expect(html).toContain('href="https://thesourceofhope.org/?action=volunteer&amp;event=x"');
  });
});
