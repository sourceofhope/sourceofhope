import { editorQuestionSchema } from "./questions";
import { z } from "zod";
import { PROGRAM_KEYS } from "@/content/programs";

/*
 * The event editor's form (slice 5.3, spec §15): one record that feeds the
 * website, Eventbrite and the Facebook packet. The form checks shape here;
 * what each platform needs before publishing is `platformProblems`.
 */

const text = (max: number) => z.string().trim().max(max, "tooLong");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time");

export const NEED_KEYS = ["food", "health", "education", "outdoors"] as const;
export const LANGUAGE_KEYS = ["en", "es", "vi"] as const;

export const shiftSchema = z
  .object({
    id: z.string().optional(),
    label: text(80).min(1, "required"),
    startTime: time,
    endTime: time,
    capacity: z.number().int("whole").min(1, "capacityMin").max(500, "capacityMax"),
  })
  .refine((s) => s.endTime > s.startTime, { path: ["endTime"], message: "endAfterStart" });

export const eventFormSchema = z
  .object({
    title: text(120).min(1, "required"),
    slug: z
      .string()
      .trim()
      .min(1, "required")
      .max(80, "tooLong")
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "slug"),
    programKey: z.enum(PROGRAM_KEYS).or(z.literal("")),
    ownership: z.enum(["tsoh", "partner"]),
    partnerName: text(120),
    partnerSignupUrl: text(500),
    date,
    startTime: time,
    endTime: time,
    venueName: text(120),
    address: text(300),
    summary: text(300),
    description: text(4000),
    openToPublic: z.boolean(),
    needCategories: z.array(z.enum(NEED_KEYS)),
    languages: z.array(z.enum(LANGUAGE_KEYS)),
    guestWho: text(500),
    guestBring: text(500),
    guestCost: text(120),
    accessibility: text(500),
    shifts: z.array(shiftSchema).max(20),
    minAge: z.number().int("whole").min(0).max(100).nullable(),
    accompanyUnderAge: z.number().int("whole").min(0).max(21),
    // Keys from the agreement library; the database refuses any it doesn't have.
    requiredAgreements: z.array(z.string().regex(/^[a-z][a-z0-9_]{1,40}$/)).max(10),
    /** Asked once per group when it signs up (design review 2026-12-12). */
    questions: z.array(editorQuestionSchema).max(15),
    volunteerExpect: text(1000),
    volunteerWear: text(500),
    cutoffHours: z.number().int("whole").min(0).max(168),
    imageAsset: z.string().regex(/^image-[A-Za-z0-9-]+$/).or(z.literal("")),
    imageAlt: text(200),
    imageConsent: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.endTime <= v.startTime) ctx.addIssue({ code: "custom", path: ["endTime"], message: "endAfterStart" });
    if (v.ownership === "partner") {
      if (!v.partnerName) ctx.addIssue({ code: "custom", path: ["partnerName"], message: "required" });
      if (!/^https:\/\/\S+$/.test(v.partnerSignupUrl)) ctx.addIssue({ code: "custom", path: ["partnerSignupUrl"], message: "https" });
      if (v.shifts.length) ctx.addIssue({ code: "custom", path: ["shifts"], message: "partnerShifts" });
    }
    if (v.imageAsset && !v.imageAlt && v.imageConsent) ctx.addIssue({ code: "custom", path: ["imageAlt"], message: "alt" });
  });

export type EventForm = z.output<typeof eventFormSchema>;

export const EMPTY_EVENT: EventForm = {
  title: "",
  slug: "",
  programKey: "",
  ownership: "tsoh",
  partnerName: "",
  partnerSignupUrl: "",
  date: "",
  startTime: "09:00",
  endTime: "12:00",
  venueName: "",
  address: "",
  summary: "",
  description: "",
  openToPublic: false,
  needCategories: [],
  languages: ["en"],
  guestWho: "",
  guestBring: "",
  guestCost: "",
  accessibility: "",
  shifts: [],
  minAge: null,
  accompanyUnderAge: 16,
  requiredAgreements: [],
  questions: [],
  volunteerExpect: "",
  volunteerWear: "",
  cutoffHours: 24,
  imageAsset: "",
  imageAlt: "",
  imageConsent: false,
};

/** "Serving Hope: Dec 25!" → "serving-hope-dec-25". */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export type Platform = "website" | "eventbrite" | "facebook_packet";

/**
 * What's missing before an event can go to each platform (spec §15:
 * "required fields are checked per selected platform"). Message keys, so
 * the editor can say them in plain words.
 */
export function platformProblems(event: EventForm): Record<Platform, string[]> {
  const base: string[] = [];
  if (!event.title) base.push("title");
  if (!event.date) base.push("date");
  if (!event.summary) base.push("summary");
  if (event.ownership === "tsoh" && !event.openToPublic && !event.needCategories.length && !event.shifts.length) base.push("guestOrVolunteer");

  const website = [...base];
  if (!event.venueName && !event.address) website.push("place");

  const eventbrite = [...base];
  if (!event.address) eventbrite.push("address");
  if (!event.description) eventbrite.push("description");
  if (event.ownership === "partner") eventbrite.push("partnerEventbrite");

  const facebook = [...base];
  if (!event.imageAsset || !event.imageConsent) facebook.push("image");

  return { website, eventbrite, facebook_packet: facebook };
}
