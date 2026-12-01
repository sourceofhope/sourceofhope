import { z } from "zod";
import { attributionSchema } from "@/lib/attribution";

/*
 * Planned-giving and sponsor inquiries (slices 4.5, 4.6). A request for a
 * conversation: never estate documents, account numbers or asset details
 * (spec §9.7), so the message is short and optional.
 */

const name = z.string().trim().min(1, "required").max(80, "tooLong");
const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[\d\s()+.-]*$/, "phone");

const contact = {
  firstName: name,
  lastName: name,
  email: z.email("email").max(254),
  phone: phone.optional().default(""),
  preferredContact: z.enum(["email", "phone"]),
  message: z.string().trim().max(1000, "tooLong").optional().default(""),
  /** Honeypot: people never see it; bots fill it. */
  website: z.string().max(0).optional().default(""),
  attribution: attributionSchema,
  locale: z.enum(["en", "es"]),
};

const phoneWhenPreferred = <T extends { preferredContact: "email" | "phone"; phone: string }>(value: T, ctx: z.RefinementCtx) => {
  if (value.preferredContact === "phone" && value.phone.replace(/\D/g, "").length < 10) ctx.addIssue({ code: "custom", path: ["phone"], message: "phoneRequired" });
};

export const plannedInquirySchema = z
  .object({ type: z.literal("planned_giving"), ...contact })
  .strict()
  .superRefine(phoneWhenPreferred);

export const sponsorInquirySchema = z
  .object({
    type: z.literal("business_sponsor"),
    businessName: name,
    tierKey: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .optional(),
    logoConsent: z.boolean().default(false),
    ...contact,
  })
  .strict()
  .superRefine(phoneWhenPreferred);

export const inquirySchema = z.union([plannedInquirySchema, sponsorInquirySchema]);
export type InquiryRequest = z.output<typeof inquirySchema>;

/** Starting a Community Sponsor subscription (slice 4.6). The tier's price comes from content on the server. */
export const sponsorshipSchema = z
  .object({
    tierKey: z.string().regex(/^[a-z0-9-]{1,40}$/),
    businessName: name,
    firstName: name,
    lastName: name,
    email: z.email("email").max(254),
    phone: phone.optional().default(""),
    logoConsent: z.boolean(),
    attribution: attributionSchema,
    locale: z.enum(["en", "es"]),
  })
  .strict();
export type SponsorshipRequest = z.output<typeof sponsorshipSchema>;
