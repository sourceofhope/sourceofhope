import "server-only";
import Stripe from "stripe";
import { env, requireEnv } from "@/lib/env.server";

/*
 * The server's Stripe client (02 §6). Amounts are always computed on the
 * server. Gifts and subscriptions carry `app=v2` metadata so webhooks can
 * tell them from the store's older payments.
 */

let client: Stripe | undefined;

export function isStripeConfigured(): boolean {
  const { STRIPE_SECRET_KEY, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY } = env();
  return Boolean(STRIPE_SECRET_KEY && NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY);
}

export function stripe(): Stripe {
  client ??= new Stripe(requireEnv("STRIPE_SECRET_KEY"), { appInfo: { name: "thesourceofhope.org" }, maxNetworkRetries: 2 });
  return client;
}

/** Stripe's locale for a Customer (02 §9: Spanish uses es-419). */
export function stripeLocale(locale: "en" | "es"): string {
  return locale === "es" ? "es-419" : "en-US";
}

export const PRODUCTS = {
  monthlyGift: { id: "tsoh_monthly_gift", name: "Monthly gift to The Source of Hope" },
  businessSponsor: { id: "tsoh_business_sponsor", name: "Community Sponsor" },
} as const;

/** The product a recurring price hangs off; created on first use with a fixed id. */
export async function ensureProduct(product: (typeof PRODUCTS)[keyof typeof PRODUCTS]): Promise<string> {
  try {
    return (await stripe().products.retrieve(product.id)).id;
  } catch (error) {
    if ((error as { code?: string }).code !== "resource_missing") throw error;
    return (await stripe().products.create({ id: product.id, name: product.name, metadata: { app: "v2" } })).id;
  }
}
