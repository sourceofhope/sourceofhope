import "server-only";
import { db, isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { canUploadImages } from "@/lib/events/image-upload";
import { eventbriteConfig } from "@/lib/events/publishing";
import { isPayPalConfigured } from "@/lib/giving/paypal";
import { isStripeConfigured, stripe } from "@/lib/giving/stripe";
import { isConstantContactConfigured } from "@/lib/newsletter/constant-contact";

/*
 * Integration health (slice 5.6, 02 §6). Shows whether each service is
 * set up and whether it answers, and which settings it needs, by name.
 * It never shows a secret. Credentials live in the hosting settings
 * (Vercel), so reconnecting means updating them there.
 */

export const INTEGRATIONS = ["database", "email", "stripe", "paypal", "eventbrite", "constantContact", "sanity", "docusign"] as const;
export type IntegrationKey = (typeof INTEGRATIONS)[number];

export type IntegrationStatus = {
  key: IntegrationKey;
  configured: boolean;
  /** "test" or "live" where the service has modes; never the key itself. */
  mode: "test" | "live" | null;
  settings: string[];
};

const SETTINGS: Record<IntegrationKey, string[]> = {
  database: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  email: ["RESEND_API_KEY", "EMAIL_FROM", "STAFF_EMAIL_INQUIRIES"],
  stripe: ["STRIPE_SECRET_KEY", "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "STRIPE_WEBHOOK_SECRET"],
  paypal: ["NEXT_PUBLIC_PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_API", "PAYPAL_WEBHOOK_ID"],
  eventbrite: ["EVENTBRITE_TOKEN", "EVENTBRITE_ORGANIZATION_ID"],
  constantContact: ["CONSTANT_CONTACT_CLIENT_ID", "CONSTANT_CONTACT_REFRESH_TOKEN", "CONSTANT_CONTACT_LIST_ID"],
  sanity: ["NEXT_PUBLIC_SANITY_PROJECT_ID", "NEXT_PUBLIC_SANITY_DATASET", "SANITY_API_READ_TOKEN", "SANITY_API_WRITE_TOKEN"],
  docusign: ["DOCUSIGN_CONNECT_HMAC_KEY"],
};

export function integrationStatuses(): IntegrationStatus[] {
  const e = env();
  const configured: Record<IntegrationKey, boolean> = {
    database: isDatabaseConfigured(),
    email: Boolean(e.RESEND_API_KEY && e.EMAIL_FROM),
    stripe: isStripeConfigured() && Boolean(e.STRIPE_WEBHOOK_SECRET),
    paypal: isPayPalConfigured(),
    eventbrite: eventbriteConfig() !== null,
    constantContact: isConstantContactConfigured(),
    sanity: canUploadImages(),
    docusign: Boolean(e.DOCUSIGN_CONNECT_HMAC_KEY),
  };
  const mode: Partial<Record<IntegrationKey, IntegrationStatus["mode"]>> = {
    stripe: e.STRIPE_SECRET_KEY ? (e.STRIPE_SECRET_KEY.startsWith("sk_live_") ? "live" : "test") : null,
    paypal: e.NEXT_PUBLIC_PAYPAL_CLIENT_ID ? (e.PAYPAL_API === "production" ? "live" : "test") : null,
  };
  return INTEGRATIONS.map((key) => ({ key, configured: configured[key], mode: mode[key] ?? null, settings: SETTINGS[key] }));
}

/** Ask the service a harmless question. Returns a short, secret-free result. */
export async function checkIntegration(key: IntegrationKey): Promise<{ ok: boolean; detail: string }> {
  const status = integrationStatuses().find((s) => s.key === key)!;
  if (!status.configured) return { ok: false, detail: "notConfigured" };
  try {
    switch (key) {
      case "database": {
        const { error } = await db().from("events").select("id", { count: "exact", head: true });
        return error ? { ok: false, detail: "noAnswer" } : { ok: true, detail: "answered" };
      }
      case "stripe":
        await stripe().balance.retrieve();
        return { ok: true, detail: "answered" };
      case "eventbrite": {
        const config = eventbriteConfig()!;
        const response = await fetch(`https://www.eventbriteapi.com/v3/organizations/${config.organizationId}/`, { headers: { Authorization: `Bearer ${config.token}` }, cache: "no-store" });
        return { ok: response.ok, detail: response.ok ? "answered" : `status${response.status}` };
      }
      default:
        // Email, PayPal, Constant Contact, Sanity and DocuSign are checked when they're used; set up is what we can see here.
        return { ok: true, detail: "configured" };
    }
  } catch {
    return { ok: false, detail: "noAnswer" };
  }
}
