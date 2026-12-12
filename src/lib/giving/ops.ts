import { utcToZoned, zonedToUtc } from "@/lib/events/time";

/*
 * Shared portal rules: report periods counted in Central time, paging, and
 * links into the payment provider's dashboard. Pure, so tested without a
 * database.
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
