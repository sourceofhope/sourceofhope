import "server-only";
import type Stripe from "stripe";
import { chargeCents, feeCents, newPublicRef, type GiftRequest } from "./gift";
import { findOrCreatePerson, insertSubscription, postgresGivingRepo } from "./repo";
import { ensureProduct, PRODUCTS, stripe, stripeLocale } from "./stripe";

/*
 * Start a one-time or monthly gift (slice 4.4). The server computes the
 * charge from the request, creates the Stripe objects and a pending record
 * with an opaque public_ref, and returns what the Payment Element needs.
 * The verified webhook, not this call or the redirect, marks it paid.
 */

export type StartedGift = { publicRef: string; clientSecret: string; chargeCents: number };

function giftMetadata(request: GiftRequest, publicRef: string): Stripe.MetadataParam {
  return {
    app: "v2",
    public_ref: publicRef,
    designation: request.designation,
    fee_covered_cents: String(request.coverFee ? feeCents(request.amountCents) : 0),
    ...(request.tribute ? { tribute_type: request.tribute.type, tribute_name: request.tribute.name } : {}),
  };
}

async function createCustomer(request: GiftRequest): Promise<Stripe.Customer> {
  return stripe().customers.create({
    email: request.donor.email,
    name: `${request.donor.firstName} ${request.donor.lastName}`,
    preferred_locales: [stripeLocale(request.locale)],
    metadata: { app: "v2" },
  });
}

export async function startGift(request: GiftRequest): Promise<StartedGift> {
  const repo = postgresGivingRepo();
  const publicRef = newPublicRef();
  const charge = chargeCents(request.amountCents, request.coverFee);
  const personId = await findOrCreatePerson({ ...request.donor, locale: request.locale });
  const customer = await createCustomer(request);
  const utm = request.attribution;
  const designation = request.designation;
  const tribute = request.tribute ? { tribute_type: request.tribute.type, tribute_name: request.tribute.name } : { tribute_type: null, tribute_name: null };

  if (request.kind === "once") {
    const intent = await stripe().paymentIntents.create(
      {
        amount: charge,
        currency: "usd",
        customer: customer.id,
        description: "Gift to The Source of Hope",
        automatic_payment_methods: { enabled: true },
        metadata: { ...giftMetadata(request, publicRef), kind: "gift" },
      },
      { idempotencyKey: `gift-${publicRef}` },
    );
    await repo.insertPayment({
      provider: "stripe",
      provider_ref: intent.id,
      public_ref: publicRef,
      kind: "gift",
      amount_cents: charge,
      fee_covered_cents: request.coverFee ? feeCents(request.amountCents) : 0,
      designation,
      ...tribute,
      person_id: personId,
      status: "pending",
      subscription_id: null,
      ...utm,
    });
    return { publicRef, clientSecret: intent.client_secret!, chargeCents: charge };
  }

  const product = await ensureProduct(PRODUCTS.monthlyGift);
  const subscription = await stripe().subscriptions.create(
    {
      customer: customer.id,
      items: [{ price_data: { currency: "usd", product, unit_amount: charge, recurring: { interval: "month" } } }],
      payment_behavior: "default_incomplete",
      payment_settings: { save_default_payment_method: "on_subscription" },
      expand: ["latest_invoice.confirmation_secret"],
      metadata: { ...giftMetadata(request, publicRef), kind: "monthly_gift" },
    },
    { idempotencyKey: `monthly-${publicRef}` },
  );
  const invoice = subscription.latest_invoice as Stripe.Invoice;
  const clientSecret = invoice.confirmation_secret?.client_secret;
  if (!clientSecret) throw new Error("subscription has no confirmation secret");

  const row = await insertSubscription({
    provider: "stripe",
    provider_ref: subscription.id,
    provider_customer_ref: customer.id,
    person_id: personId,
    kind: "monthly_gift",
    amount_cents: charge,
    tier_key: null,
    business_name: null,
    designation,
    ...tribute,
    utm_source: utm.utm_source ?? null,
    utm_medium: utm.utm_medium ?? null,
    utm_campaign: utm.utm_campaign ?? null,
    utm_content: utm.utm_content ?? null,
    landing_path: utm.landing_path ?? null,
  });
  // The first invoice's record holds the public_ref the thank-you step looks up.
  await repo.insertPayment({
    provider: "stripe",
    provider_ref: invoice.id!,
    public_ref: publicRef,
    kind: "subscription_invoice",
    amount_cents: charge,
    fee_covered_cents: request.coverFee ? feeCents(request.amountCents) : 0,
    designation,
    ...tribute,
    person_id: personId,
    status: "pending",
    subscription_id: row.id,
    ...utm,
  });
  return { publicRef, clientSecret, chargeCents: charge };
}
