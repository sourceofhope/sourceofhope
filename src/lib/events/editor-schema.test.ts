import { describe, expect, it } from "vitest";
import { EMPTY_EVENT, eventFormSchema, platformProblems, slugify, type EventForm } from "./editor-schema";

const ready: EventForm = {
  ...EMPTY_EVENT,
  title: "Serving Hope meal service",
  slug: "serving-hope-meal-service",
  programKey: "servingHope",
  date: "2026-12-25",
  venueName: "The Source of Hope",
  address: "1108 W Parker Rd, Plano, TX",
  summary: "A hot meal for our neighbors.",
  description: "Serve, greet guests and clean up.",
  openToPublic: true,
  shifts: [{ label: "Serving", startTime: "09:00", endTime: "11:00", capacity: 15 }],
  imageAsset: "image-abc123-1200x800-jpg",
  imageAlt: "Volunteers serving meals",
  imageConsent: true,
};

describe("eventFormSchema", () => {
  it("accepts a complete event", () => {
    expect(eventFormSchema.safeParse(ready).success).toBe(true);
  });

  it("needs the end after the start, for the event and each shift", () => {
    const issues = eventFormSchema.safeParse({ ...ready, endTime: "08:00", shifts: [{ label: "A", startTime: "10:00", endTime: "09:00", capacity: 5 }] }).error!.issues;
    expect(issues.map((i) => i.path.join("."))).toEqual(expect.arrayContaining(["endTime", "shifts.0.endTime"]));
  });

  it("asks partner events for a name and an https sign-up link, and no shifts", () => {
    const issues = eventFormSchema.safeParse({ ...ready, ownership: "partner", partnerSignupUrl: "http://x.org" }).error!.issues;
    expect(issues.map((i) => i.message)).toEqual(expect.arrayContaining(["required", "https", "partnerShifts"]));
  });

  it("rejects a bad slug", () => {
    expect(eventFormSchema.safeParse({ ...ready, slug: "Bad Slug" }).success).toBe(false);
  });
});

describe("slugify", () => {
  it("makes a URL-safe slug", () => {
    expect(slugify("Serving Hope: Dec 25!")).toBe("serving-hope-dec-25");
    expect(slugify("  Café Día  ")).toBe("cafe-dia");
  });
});

describe("platformProblems", () => {
  it("is empty for a complete event", () => {
    expect(platformProblems(ready)).toEqual({ website: [], eventbrite: [], facebook_packet: [] });
  });

  it("names what each platform still needs", () => {
    const problems = platformProblems({ ...ready, address: "", description: "", imageConsent: false });
    expect(problems.website).toEqual([]);
    expect(problems.eventbrite).toEqual(["address", "description"]);
    expect(problems.facebook_packet).toEqual(["image"]);
  });

  it("needs guest or volunteer information for our own events", () => {
    expect(platformProblems({ ...ready, openToPublic: false, shifts: [] }).website).toContain("guestOrVolunteer");
  });
});
