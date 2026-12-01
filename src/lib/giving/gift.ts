import { z } from "zod";
import { PROGRAM_KEYS } from "@/content/programs";
import { attributionSchema } from "@/lib/attribution";

/*
 * Gift rules (spec §9.7). The browser shows these numbers, but the server
 * recomputes every amount from the request before it reaches Stripe or
 * PayPal; nothing the browser sends as a total is trusted.
 */

export const GIFT_PRESETS = {
  once: [25, 50, 100, 250],
  monthly: [15, 25, 50, 100],
} as const;
export const GIFT_DEFAULT = { once: 100, monthly: 25 } as const;
export const GIFT_MIN_DOLLARS = 5;
/** A sanity cap for online gifts; larger gifts are a conversation. */
export const GIFT_MAX_DOLLARS = 25_000;
/** "Add 3% to cover card processing fees" (spec §9.7). */
export const FEE_RATE = 0.03;

export const DESIGNATIONS = ["general", ...PROGRAM_KEYS] as const;
export type Designation = (typeof DESIGNATIONS)[number];

export type GiftKind = "once" | "monthly";

/** The fee added when the donor covers it, in cents, rounded to the nearest cent. */
export function feeCents(amountCents: number): number {
  return Math.round(amountCents * FEE_RATE);
}

/** What is charged: the gift plus the fee if covered. */
export function chargeCents(amountCents: number, coverFee: boolean): number {
  return amountCents + (coverFee ? feeCents(amountCents) : 0);
}

/** "About {n} meals" for a gift, or null when the ratio isn't set yet (content task). */
export function mealsFor(amountDollars: number, mealsPerDollar: number | null | undefined): number | null {
  if (!mealsPerDollar || mealsPerDollar <= 0 || !Number.isFinite(amountDollars) || amountDollars <= 0) return null;
  return Math.floor(amountDollars * mealsPerDollar);
}

/** Parse a typed custom amount ("$1,250.50") to whole cents, or null. */
export function parseDollars(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

const name = z.string().trim().min(1, "required").max(80, "tooLong");

export const donorSchema = z.object({
  firstName: name,
  lastName: name,
  email: z.email("email").max(254),
});
export type Donor = z.output<typeof donorSchema>;

/** A gift request from the Hub (one-time or monthly). */
export const giftRequestSchema = z
  .object({
    kind: z.enum(["once", "monthly"]),
    amountCents: z
      .number()
      .int()
      .min(GIFT_MIN_DOLLARS * 100)
      .max(GIFT_MAX_DOLLARS * 100),
    coverFee: z.boolean(),
    designation: z.enum(DESIGNATIONS),
    tribute: z
      .object({ type: z.enum(["honor", "memory"]), name: z.string().trim().min(1).max(100) })
      .nullable(),
    donor: donorSchema,
    attribution: attributionSchema,
    locale: z.enum(["en", "es"]),
  })
  .strict();
export type GiftRequest = z.output<typeof giftRequestSchema>;

/** Opaque reference for `?ref=` (02 §3): 18 random bytes, URL-safe, never a provider id. */
export function newPublicRef(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Buffer.from(bytes).toString("base64url");
}

/** j•••@example.com — enough for a donor to recognise, nothing more (02 §3). */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "•••";
  return `${local[0]}•••@${domain}`;
}
