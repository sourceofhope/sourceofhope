import "server-only";
import { ORGANIZATION } from "@/content/organization";
import { getGiveContent } from "@/lib/content/loaders";
import { db } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { InquiryNotificationEmail } from "@/lib/email/templates/inquiry";
import { env } from "@/lib/env.server";
import { createLogger } from "@/lib/platform/log";
import { newPublicRef } from "./gift";
import type { InquiryRequest, SponsorshipRequest } from "./inquiry";
import { findOrCreatePerson, insertSubscription, postgresGivingRepo } from "./repo";
import { ensureProduct, PRODUCTS, stripe, stripeLocale } from "./stripe";
import type Stripe from "stripe";

const log = createLogger("give.inquiry");

/** Store an inquiry and tell staff (spec §9.7). The email failing doesn't lose the inquiry. */
export async function createInquiry(request: InquiryRequest): Promise<void> {
  const personId = await findOrCreatePerson({ firstName: request.firstName, lastName: request.lastName, email: request.email, phone: request.phone || null, locale: request.locale });
  const sponsor = request.type === "business_sponsor" ? request : null;
  const { error } = await db()
    .from("inquiries")
    .insert({
      type: request.type,
      person_id: personId,
      preferred_contact: request.preferredContact,
      message: request.message || null,
      business_name: sponsor?.businessName ?? null,
      tier_key: sponsor?.tierKey ?? null,
      logo_listing_consent: sponsor ? sponsor.logoConsent : null,
      ...request.attribution,
    });
  if (error) throw new Error(`insert inquiry: ${error.message}`);

  const site = env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org";
  try {
    await sendEmail({
      to: env().STAFF_EMAIL_INQUIRIES ?? ORGANIZATION.email.display,
      subject: request.type === "planned_giving" ? "New planned giving inquiry" : "New Community Sponsor inquiry",
      replyTo: request.email,
      tag: "inquiry",
      body: InquiryNotificationEmail({
        kind: request.type,
        name: `${request.firstName} ${request.lastName}`,
        email: request.email,
        phone: request.phone || null,
        preferredContact: request.preferredContact,
        businessName: sponsor?.businessName ?? null,
        tier: sponsor?.tierKey ?? null,
        logoConsent: sponsor?.logoConsent ?? null,
        message: request.message || null,
        portalUrl: `${site}/staff/inquiries`,
      }),
    });
  } catch (error) {
    // Stored is what matters; the portal's queue shows it either way.
    log.error("inquiry notification failed", { error });
  }
}

/** Start a Community Sponsor subscription at the tier's price from content (slice 4.6). */
export async function startSponsorship(request: SponsorshipRequest): Promise<{ publicRef: string; clientSecret: string; chargeCents: number } | null> {
  const tier = (await getGiveContent(request.locale)).tiers.find((t) => t.key === request.tierKey);
  if (!tier) return null;
  const charge = Math.round(tier.monthlyAmount * 100);
  const publicRef = newPublicRef();
  const personId = await findOrCreatePerson({ firstName: request.firstName, lastName: request.lastName, email: request.email, phone: request.phone || null, locale: request.locale });
  const customer = await stripe().customers.create({
    email: request.email,
    name: request.businessName,
    preferred_locales: [stripeLocale(request.locale)],
    metadata: { app: "v2", contact: `${request.firstName} ${request.lastName}` },
  });
  const product = await ensureProduct(PRODUCTS.businessSponsor);
  const subscription = await stripe().subscriptions.create(
    {
      customer: customer.id,
      items: [{ price_data: { currency: "usd", product, unit_amount: charge, recurring: { interval: "month" } } }],
      payment_behavior: "default_incomplete",
      payment_settings: { save_default_payment_method: "on_subscription" },
      expand: ["latest_invoice.confirmation_secret"],
      metadata: { app: "v2", kind: "business_sponsor", tier_key: tier.key, public_ref: publicRef, fee_covered_cents: "0" },
    },
    { idempotencyKey: `sponsor-${publicRef}` },
  );
  const invoice = subscription.latest_invoice as Stripe.Invoice;
  const clientSecret = invoice.confirmation_secret?.client_secret;
  if (!clientSecret || !invoice.id) throw new Error("subscription has no confirmation secret");
  const utm = request.attribution;
  const row = await insertSubscription({
    provider: "stripe",
    provider_ref: subscription.id,
    provider_customer_ref: customer.id,
    person_id: personId,
    kind: "business_sponsor",
    amount_cents: charge,
    tier_key: tier.key,
    business_name: request.businessName,
    logo_listing_consent: request.logoConsent,
    designation: "general",
    tribute_type: null,
    tribute_name: null,
    utm_source: utm.utm_source ?? null,
    utm_medium: utm.utm_medium ?? null,
    utm_campaign: utm.utm_campaign ?? null,
    utm_content: utm.utm_content ?? null,
    landing_path: utm.landing_path ?? null,
  });
  await postgresGivingRepo().insertPayment({
    provider: "stripe",
    provider_ref: invoice.id,
    public_ref: publicRef,
    kind: "sponsor_invoice",
    amount_cents: charge,
    fee_covered_cents: 0,
    designation: "general",
    tribute_type: null,
    tribute_name: null,
    person_id: personId,
    status: "pending",
    subscription_id: row.id,
    ...utm,
  });
  return { publicRef, clientSecret, chargeCents: charge };
}
