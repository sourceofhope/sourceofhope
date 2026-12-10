import "server-only";
import { env, requireEnv } from "@/lib/env.server";
import { chargeCents, feeCents, newPublicRef, type GiftRequest } from "./gift";
import { findOrCreatePerson, postgresGivingRepo, type GivingRepo, type PaymentRow } from "./repo";

/*
 * PayPal one-time gifts (02 §6: Orders API). Monthly gifts use Stripe only.
 * The server sets the amount; capture happens on the server after the
 * donor approves; PayPal's verified webhook is a second path to "paid".
 */

export function isPayPalConfigured(): boolean {
  const { NEXT_PUBLIC_PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET } = env();
  return Boolean(NEXT_PUBLIC_PAYPAL_CLIENT_ID && PAYPAL_CLIENT_SECRET);
}

function apiBase(): string {
  return env().PAYPAL_API === "production" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

async function accessToken(): Promise<string> {
  const auth = Buffer.from(`${requireEnv("NEXT_PUBLIC_PAYPAL_CLIENT_ID")}:${requireEnv("PAYPAL_CLIENT_SECRET")}`).toString("base64");
  const response = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`paypal token ${response.status}`);
  return ((await response.json()) as { access_token: string }).access_token;
}

async function paypal<T>(path: string, init: { method: "GET" | "POST"; body?: unknown; requestId?: string }): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${await accessToken()}`,
      "Content-Type": "application/json",
      ...(init.requestId ? { "PayPal-Request-Id": init.requestId } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`paypal ${init.method} ${path.split("/").slice(0, 4).join("/")} ${response.status}`);
  return (await response.json()) as T;
}

const dollars = (cents: number) => (cents / 100).toFixed(2);

/** Create the order and its pending record. */
export async function createPayPalGift(request: GiftRequest): Promise<{ orderId: string; publicRef: string }> {
  if (request.kind !== "once") throw new Error("PayPal takes one-time gifts only");
  const publicRef = newPublicRef();
  const charge = chargeCents(request.amountCents, request.coverFee);
  const personId = await findOrCreatePerson({ ...request.donor, locale: request.locale });
  const order = await paypal<{ id: string }>("/v2/checkout/orders", {
    method: "POST",
    requestId: `gift-${publicRef}`,
    body: {
      intent: "CAPTURE",
      purchase_units: [
        {
          custom_id: publicRef,
          description: "Gift to The Source of Hope",
          amount: { currency_code: "USD", value: dollars(charge) },
        },
      ],
      payment_source: {
        paypal: { experience_context: { brand_name: "The Source of Hope", shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW", locale: request.locale === "es" ? "es-US" : "en-US" } },
      },
    },
  });
  await postgresGivingRepo().insertPayment({
    provider: "paypal",
    provider_ref: order.id,
    public_ref: publicRef,
    kind: "gift",
    amount_cents: charge,
    fee_covered_cents: request.coverFee ? feeCents(request.amountCents) : 0,
    designation: request.designation,
    tribute_type: request.tribute?.type ?? null,
    tribute_name: request.tribute?.name ?? null,
    person_id: personId,
    status: "pending",
    subscription_id: null,
    ...request.attribution,
  });
  return { orderId: order.id, publicRef };
}

type Capture = { status: string; purchase_units?: { payments?: { captures?: { id: string; status: string; amount: { value: string } }[] } }[] };

/**
 * Capture an approved order. Returns the gift's public_ref, or null when
 * the order isn't ours. `onPaid` sends the receipt once.
 */
export async function capturePayPalGift(orderId: string, onPaid: (payment: PaymentRow) => Promise<void>, repo: GivingRepo = postgresGivingRepo()): Promise<{ publicRef: string; status: "succeeded" | "failed" } | null> {
  const payment = await repo.findPayment("paypal", orderId);
  if (!payment) return null;
  if (payment.status === "succeeded") return { publicRef: payment.public_ref, status: "succeeded" };
  const result = await paypal<Capture>(`/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, { method: "POST", requestId: `capture-${payment.public_ref}` });
  const capture = result.purchase_units?.[0]?.payments?.captures?.[0];
  if (result.status !== "COMPLETED" || !capture || capture.status !== "COMPLETED") {
    await repo.updatePayment(payment.id, { status: "failed" });
    return { publicRef: payment.public_ref, status: "failed" };
  }
  const amount = Math.round(Number(capture.amount.value) * 100);
  await repo.updatePayment(payment.id, { status: "succeeded", amount_cents: amount });
  if (await repo.claimReceipt(payment.id)) {
    try {
      await onPaid({ ...payment, status: "succeeded", amount_cents: amount });
    } catch (error) {
      await repo.updatePayment(payment.id, { receipt_sent_at: null });
      throw error;
    }
  }
  return { publicRef: payment.public_ref, status: "succeeded" };
}

/** An order as PayPal has it now (reconcile-payments, slice 7.5). Null when PayPal has no such order. */
export async function getPayPalOrder(orderId: string): Promise<{ status?: string; purchase_units?: { payments?: { captures?: { status?: string; amount?: { value: string } }[] } }[] } | null> {
  try {
    return await paypal(`/v2/checkout/orders/${encodeURIComponent(orderId)}`, { method: "GET" });
  } catch (error) {
    if (error instanceof Error && / 404$/.test(error.message)) return null;
    throw error;
  }
}

/** Ask PayPal to verify a webhook's signature (PayPal's documented method). */
export async function verifyPayPalWebhook(headers: Headers, event: unknown): Promise<boolean> {
  const webhookId = env().PAYPAL_WEBHOOK_ID;
  if (!webhookId) return false;
  const result = await paypal<{ verification_status: string }>("/v1/notifications/verify-webhook-signature", {
    method: "POST",
    body: {
      auth_algo: headers.get("paypal-auth-algo"),
      cert_url: headers.get("paypal-cert-url"),
      transmission_id: headers.get("paypal-transmission-id"),
      transmission_sig: headers.get("paypal-transmission-sig"),
      transmission_time: headers.get("paypal-transmission-time"),
      webhook_id: webhookId,
      webhook_event: event,
    },
  });
  return result.verification_status === "SUCCESS";
}
