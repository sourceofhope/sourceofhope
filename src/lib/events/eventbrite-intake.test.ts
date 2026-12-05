import { describe, expect, it } from "vitest";
import { EventbriteError, listEventOrders, orderIdFromWebhook, orderToIntake, syncTicketCapacity, type EventbriteOrder } from "./eventbrite";

const config = { token: "tok", organizationId: "org1" };

function fakeFetch(handler: (path: string, init: RequestInit) => unknown) {
  const calls: { path: string; method: string; body: unknown }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    const path = url.replace("https://www.eventbriteapi.com/v3", "");
    calls.push({ path, method: String(init.method), body: init.body ? JSON.parse(String(init.body)) : undefined });
    return new Response(JSON.stringify(handler(path, init) ?? {}), { status: 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

// Fixtures shaped like Eventbrite's /orders responses with expand=attendees.
const attendee = (id: string, first: string, last: string, email: string, extra: object = {}) => ({ id, status: "Attending", cancelled: false, refunded: false, profile: { first_name: first, last_name: last, email }, ...extra });
const order = (extra: Partial<EventbriteOrder> = {}): EventbriteOrder => ({
  id: "5001",
  event_id: "e1",
  status: "placed",
  first_name: "Rosa",
  last_name: "Diaz",
  email: "rosa@example.com",
  attendees: [attendee("a1", "Rosa", "Diaz", "rosa@example.com")],
  ...extra,
});

describe("orderToIntake", () => {
  it("a single RSVP: the buyer is the party, holding their own ticket", () => {
    expect(orderToIntake(order())).toEqual({
      orderId: "5001",
      eventbriteEventId: "e1",
      ticketCount: 1,
      buyer: { firstName: "Rosa", lastName: "Diaz", email: "rosa@example.com", attendeeId: "a1" },
      attendees: [],
      cancelled: false,
    });
  });

  it("named guests become people; a guest given the buyer's email gets none of their own", () => {
    const intake = orderToIntake(
      order({ attendees: [attendee("a1", "Rosa", "Diaz", "rosa@example.com"), attendee("a2", "Tom", "Diaz", "tom@example.com"), attendee("a3", "Ivy", "Diaz", "ROSA@example.com")] }),
    );
    expect(intake.ticketCount).toBe(3);
    expect(intake.attendees).toEqual([
      { attendeeId: "a2", firstName: "Tom", lastName: "Diaz", email: "tom@example.com" },
      { attendeeId: "a3", firstName: "Ivy", lastName: "Diaz", email: "" },
    ]);
  });

  it("tickets carrying the buyer's details or Eventbrite's placeholder count toward the size but aren't people", () => {
    const intake = orderToIntake(
      order({ attendees: [attendee("a1", "Rosa", "Diaz", "rosa@example.com"), attendee("a2", "Rosa", "Diaz", "rosa@example.com"), attendee("a3", "Info Requested", "Info Requested", "")] }),
    );
    expect(intake.ticketCount).toBe(3);
    expect(intake.attendees).toEqual([]);
    expect(intake.buyer.attendeeId).toBe("a1");
  });

  it("cancelled or refunded tickets don't count; a fully refunded order is a cancellation", () => {
    const partly = orderToIntake(order({ attendees: [attendee("a1", "Rosa", "Diaz", "rosa@example.com"), attendee("a2", "Tom", "Diaz", "", { cancelled: true })] }));
    expect(partly).toMatchObject({ ticketCount: 1, attendees: [], cancelled: false });
    expect(orderToIntake(order({ status: "refunded" })).cancelled).toBe(true);
    expect(orderToIntake(order({ attendees: [attendee("a1", "Rosa", "Diaz", "", { refunded: true })] })).cancelled).toBe(true);
  });

  it("a buyer without a ticket of their own still registers the party", () => {
    const intake = orderToIntake(order({ attendees: [attendee("a2", "Tom", "Diaz", "tom@example.com")] }));
    expect(intake.buyer.attendeeId).toBeNull();
    expect(intake.attendees.map((a) => a.firstName)).toEqual(["Tom"]);
  });
});

describe("listEventOrders", () => {
  it("follows continuation pages with attendees expanded", async () => {
    const { fn, calls } = fakeFetch((path) =>
      path.includes("continuation=c2") ? { orders: [order({ id: "2" })], pagination: { has_more_items: false } } : { orders: [order({ id: "1" })], pagination: { has_more_items: true, continuation: "c2" } },
    );
    expect((await listEventOrders(config, "e1", fn)).map((o) => o.id)).toEqual(["1", "2"]);
    expect(calls.map((c) => [c.method, c.path])).toEqual([
      ["GET", "/events/e1/orders/?expand=attendees"],
      ["GET", "/events/e1/orders/?expand=attendees&continuation=c2"],
    ]);
  });
});

describe("orderIdFromWebhook", () => {
  it("accepts only Eventbrite order URLs", () => {
    expect(orderIdFromWebhook("https://www.eventbriteapi.com/v3/orders/123456/")).toBe("123456");
    expect(orderIdFromWebhook("https://www.eventbriteapi.com/v3/events/123/")).toBeNull();
    expect(orderIdFromWebhook("https://evil.example/v3/orders/1/")).toBeNull();
    expect(orderIdFromWebhook("https://www.eventbriteapi.com.evil.example/v3/orders/1/")).toBeNull();
    expect(orderIdFromWebhook(42)).toBeNull();
  });
});

describe("syncTicketCapacity", () => {
  it("sets the RSVP ticket to tickets taken plus our remaining capacity", async () => {
    const { fn, calls } = fakeFetch((path) => (path === "/events/e1/ticket_classes/" ? { ticket_classes: [{ id: "t1", quantity_total: 30, quantity_sold: 4 }] } : {}));
    expect(await syncTicketCapacity(config, "e1", 12, fn)).toEqual({ quantityTotal: 16, changed: true });
    expect(calls[1]).toEqual({ path: "/events/e1/ticket_classes/t1/", method: "POST", body: { ticket_class: { quantity_total: 16 } } });
  });

  it("sells out when nothing remains, and writes nothing when the number is already right", async () => {
    const { fn, calls } = fakeFetch(() => ({ ticket_classes: [{ id: "t1", quantity_total: 4, quantity_sold: 4 }] }));
    expect(await syncTicketCapacity(config, "e1", 0, fn)).toEqual({ quantityTotal: 4, changed: false });
    expect(calls).toHaveLength(1);
  });

  it("says so when the listing has no ticket", async () => {
    const { fn } = fakeFetch(() => ({ ticket_classes: [] }));
    await expect(syncTicketCapacity(config, "e1", 3, fn)).rejects.toBeInstanceOf(EventbriteError);
  });
});
