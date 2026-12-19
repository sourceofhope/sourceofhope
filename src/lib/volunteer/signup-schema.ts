import { z } from "zod";
import { attributionSchema } from "@/lib/attribution";
import { PARTY_MAX } from "./party";

/*
 * A volunteer sign-up from the Hub (slice 6.1, spec §9.6). The same schema
 * checks the form in the browser and the request on the server.
 */

const name = z.string().trim().min(1, "required").max(80, "tooLong");
const optionalEmail = z.email("email").max(254).or(z.literal(""));
const thisYear = new Date().getUTCFullYear();

export const memberSchema = z
  .object({
    key: z.string().regex(/^[a-z0-9-]{1,24}$/),
    firstName: name,
    lastName: name,
    email: optionalEmail,
    phone: z
      .string()
      .trim()
      .max(30)
      .regex(/^[\d\s()+.-]*$/, "phone"),
    age: z.enum(["adult", "minor"]),
    birthYear: z
      .number()
      .int("birthYear")
      .min(thisYear - 18, "birthYear")
      .max(thisYear, "birthYear")
      .nullable(),
    isRegistrant: z.boolean(),
    signedForByRegistrant: z.boolean(),
    guardianEmail: optionalEmail,
    photoConsent: z.boolean(),
    shiftIds: z.array(z.uuid()).min(1, "needsShift").max(20),
  })
  .superRefine((m, ctx) => {
    if (m.age === "minor" && m.birthYear === null) ctx.addIssue({ code: "custom", path: ["birthYear"], message: "birthYear" });
    if (m.isRegistrant && !m.email) ctx.addIssue({ code: "custom", path: ["email"], message: "required" });
    if (m.isRegistrant && m.phone.replace(/\D/g, "").length < 10) ctx.addIssue({ code: "custom", path: ["phone"], message: "phoneRequired" });
  });

export type SignupMember = z.output<typeof memberSchema>;

export const signupSchema = z
  .object({
    event: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/),
    members: z.array(memberSchema).min(1).max(PARTY_MAX),
    /** Answers to the event's sign-up questions, by question id (design review 2026-12-12). */
    answers: z.record(z.uuid(), z.string().max(1000)).optional().default({}),
    attribution: attributionSchema,
    locale: z.enum(["en", "es"]),
    /** Honeypot. */
    website: z.string().max(0).optional().default(""),
  })
  .strict();

export type SignupRequest = z.output<typeof signupSchema>;

export type SignupIssue = { code: string; key?: string; minAge?: number; underAge?: number; max?: number; shiftId?: string; questionId?: string };

export type SignupResult =
  | {
      ok: true;
      /** People the registrant signs for now (themselves and minors they're the guardian of). */
      signsFor: string[];
      /** Adults and outside guardians who get their own email to finish. */
      emailed: string[];
      /** Everyone already covered by a valid agreement. */
      confirmed: string[];
      cutoffAt: string;
      /** DocuSign is connected, so the registrant can sign now in this browser. */
      canSignNow: boolean;
    }
  | { ok: false; error: "invalid" | "unavailable" | "past_cutoff" | "too_many" | "failed"; issues?: SignupIssue[] };
