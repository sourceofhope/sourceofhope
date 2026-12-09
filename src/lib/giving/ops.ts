import { utcToZoned, zonedToUtc } from "@/lib/events/time";

/*
 * The portal's Giving view (slice 7.1): periods counted in Central time,
 * filters, how each payment reads, and links into the provider's dashboard.
 * Pure, so the rules are tested without a database.
 */

export const GIVING_PERIODS = ["30d", "month", "lastMonth", "year", "lastYear", "all"] as const;
export type GivingPeriod = (typeof GIVING_PERIODS)[number];

export function parsePeriod(value: string | undefined): GivingPeriod {
  return (GIVING_PERIODS as readonly string[]).includes(value ?? "") ? (value as GivingPeriod) : "30d";
}

/** A period as [from, to) instants; null means open-ended. Months and years start at midnight Central. */
export function periodRange(period: GivingPeriod, now: Date): { from: string | null; to: string | null } {
  const today = utcToZoned(now.toISOString()).date;
  const [year, month] = today.split("-").map(Number);
  const start = (y: number, m: number) => {
    const normalized = new Date(Date.UTC(y, m - 1, 1));
    return zonedToUtc(`${normalized.getUTCFullYear()}-${String(normalized.getUTCMonth() + 1).padStart(2, "0")}-01`, "00:00");
  };
  switch (period) {
    case "30d":
      return { from: new Date(now.getTime() - 30 * 86_400_000).toISOString(), to: null };
    case "month":
      return { from: start(year, month), to: null };
    case "lastMonth":
      return { from: start(year, month - 1), to: start(year, month) };
    case "year":
      return { from: start(year, 1), to: null };
    case "lastYear":
      return { from: start(year - 1, 1), to: start(year, 1) };
    case "all":
      return { from: null, to: null };
  }
}

/** What staff filter by, and the payment kinds behind each. Store orders live in Store Orders (7.3). */
export const GIVING_KINDS = { gift: ["gift"], monthly: ["subscription_invoice"], sponsor: ["sponsor_invoice"] } as const;
export type GivingKind = keyof typeof GIVING_KINDS;
export const ALL_GIVING_KINDS = ["gift", "subscription_invoice", "sponsor_invoice"];

export function parseKind(value: string | undefined): GivingKind | null {
  return value && Object.hasOwn(GIVING_KINDS, value) ? (value as GivingKind) : null;
}

export const PAYMENT_FILTERS = ["succeeded", "recovered", "failed", "pending", "refunded"] as const;
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number];

export function parsePaymentFilter(value: string | undefined): PaymentFilter | null {
  return (PAYMENT_FILTERS as readonly string[]).includes(value ?? "") ? (value as PaymentFilter) : null;
}

export type PaymentState = "succeeded" | "recovered" | "failed" | "pending" | "refunded" | "partially_refunded";

/** How a payment reads: a success after a failed attempt is "recovered". */
export function paymentState(row: { status: string; failed_at: string | null }): PaymentState {
  if (row.status === "succeeded" && row.failed_at) return "recovered";
  return row.status as PaymentState;
}

export const SUBSCRIPTION_FILTERS = ["active", "past_due", "canceled", "incomplete"] as const;
export type SubscriptionFilter = (typeof SUBSCRIPTION_FILTERS)[number];

export function parseSubscriptionFilter(value: string | undefined): SubscriptionFilter | null {
  return (SUBSCRIPTION_FILTERS as readonly string[]).includes(value ?? "") ? (value as SubscriptionFilter) : null;
}

const STRIPE_PATHS: [prefix: string, path: string][] = [
  ["pi_", "payments"],
  ["in_", "invoices"],
  ["sub_", "subscriptions"],
  ["cus_", "customers"],
];

/**
 * The record in the provider's dashboard. Stripe links go straight to the
 * object (test-mode links when the key is a test key). PayPal's Orders API
 * id isn't what PayPal's activity pages use, so there's no direct link.
 */
export function dashboardUrl(provider: string, ref: string, testMode: boolean): string | null {
  if (provider !== "stripe") return null;
  const match = STRIPE_PATHS.find(([prefix]) => ref.startsWith(prefix));
  if (!match || !/^[A-Za-z0-9_]+$/.test(ref)) return null;
  return `https://dashboard.stripe.com${testMode ? "/test" : ""}/${match[1]}/${ref}`;
}

/** A sponsorship tier's key as words: "community-partner" → "Community partner". */
export function tierLabel(key: string): string {
  const words = key.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Pages of 50, numbered from 1. */
export const PAGE_SIZE = 50;

export function parsePage(value: string | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1;
}
