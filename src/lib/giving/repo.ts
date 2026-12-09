import "server-only";
import type { Attribution } from "@/lib/attribution";
import { db } from "@/lib/db/client";

/*
 * Giving records in Postgres (02 §4). No card, bank or PayPal account data
 * is ever stored: only provider references, amounts and what the donor chose.
 */

export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded" | "partially_refunded";
export type SubscriptionStatus = "incomplete" | "active" | "past_due" | "canceled";

export type PaymentRow = {
  id: string;
  provider: "stripe" | "paypal";
  provider_ref: string;
  public_ref: string;
  kind: "gift" | "subscription_invoice" | "sponsor_invoice" | "store_order";
  amount_cents: number;
  fee_covered_cents: number;
  designation: string | null;
  tribute_type: "honor" | "memory" | null;
  tribute_name: string | null;
  person_id: string | null;
  status: PaymentStatus;
  subscription_id: string | null;
  receipt_sent_at: string | null;
  refunded_cents: number;
  failed_at: string | null;
  created_at: string;
};

export type SubscriptionRow = {
  id: string;
  provider_ref: string;
  provider_customer_ref: string | null;
  person_id: string | null;
  kind: "monthly_gift" | "business_sponsor";
  amount_cents: number;
  tier_key: string | null;
  business_name: string | null;
  designation: string | null;
  tribute_type: "honor" | "memory" | null;
  tribute_name: string | null;
  status: SubscriptionStatus;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  landing_path: string | null;
};

export type PersonRow = { id: string; first_name: string; last_name: string; email: string | null; preferred_locale: string };

/** What the webhook handler and receipts need from storage; Postgres below, fakes in tests. */
export interface GivingRepo {
  findPayment(provider: "stripe" | "paypal", providerRef: string): Promise<PaymentRow | null>;
  findPaymentByPublicRef(publicRef: string): Promise<PaymentRow | null>;
  insertPayment(row: Omit<PaymentRow, "id" | "created_at" | "receipt_sent_at" | "refunded_cents" | "failed_at"> & Partial<Attribution>): Promise<PaymentRow>;
  updatePayment(id: string, patch: Partial<Pick<PaymentRow, "status" | "amount_cents" | "receipt_sent_at" | "refunded_cents" | "failed_at">>): Promise<void>;
  /** Claim the right to send a payment's receipt: true once, false ever after. */
  claimReceipt(id: string): Promise<boolean>;
  findSubscription(providerRef: string): Promise<SubscriptionRow | null>;
  findSubscriptionById(id: string): Promise<SubscriptionRow | null>;
  updateSubscription(id: string, patch: Partial<Pick<SubscriptionRow, "status" | "amount_cents">> & { canceled_at?: string | null }): Promise<void>;
  findPerson(id: string): Promise<PersonRow | null>;
}

const PAYMENT_COLUMNS =
  "id, provider, provider_ref, public_ref, kind, amount_cents, fee_covered_cents, designation, tribute_type, tribute_name, person_id, status, subscription_id, receipt_sent_at, refunded_cents, failed_at, created_at";
const SUBSCRIPTION_COLUMNS =
  "id, provider_ref, provider_customer_ref, person_id, kind, amount_cents, tier_key, business_name, designation, tribute_type, tribute_name, status, utm_source, utm_medium, utm_campaign, utm_content, landing_path";

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "no row"}`);
}

export function postgresGivingRepo(): GivingRepo {
  return {
    async findPayment(provider, providerRef) {
      const { data, error } = await db().from("payments").select(PAYMENT_COLUMNS).eq("provider", provider).eq("provider_ref", providerRef).maybeSingle<PaymentRow>();
      if (error) fail("find payment", error);
      return data;
    },
    async findPaymentByPublicRef(publicRef) {
      const { data, error } = await db().from("payments").select(PAYMENT_COLUMNS).eq("public_ref", publicRef).maybeSingle<PaymentRow>();
      if (error) fail("find payment by ref", error);
      return data;
    },
    async insertPayment(row) {
      const { data, error } = await db().from("payments").insert(row).select(PAYMENT_COLUMNS).single<PaymentRow>();
      if (error || !data) fail("insert payment", error);
      return data;
    },
    async updatePayment(id, patch) {
      const { error } = await db().from("payments").update(patch).eq("id", id);
      if (error) fail("update payment", error);
    },
    async claimReceipt(id) {
      const { data, error } = await db().from("payments").update({ receipt_sent_at: new Date().toISOString() }).eq("id", id).is("receipt_sent_at", null).select("id");
      if (error) fail("claim receipt", error);
      return (data ?? []).length === 1;
    },
    async findSubscription(providerRef) {
      const { data, error } = await db().from("subscriptions").select(SUBSCRIPTION_COLUMNS).eq("provider", "stripe").eq("provider_ref", providerRef).maybeSingle<SubscriptionRow>();
      if (error) fail("find subscription", error);
      return data;
    },
    async findSubscriptionById(id) {
      const { data, error } = await db().from("subscriptions").select(SUBSCRIPTION_COLUMNS).eq("id", id).maybeSingle<SubscriptionRow>();
      if (error) fail("find subscription", error);
      return data;
    },
    async updateSubscription(id, patch) {
      const { error } = await db().from("subscriptions").update(patch).eq("id", id);
      if (error) fail("update subscription", error);
    },
    async findPerson(id) {
      const { data, error } = await db().from("people").select("id, first_name, last_name, email, preferred_locale").eq("id", id).maybeSingle<PersonRow>();
      if (error) fail("find person", error);
      return data;
    },
  };
}

/**
 * A donor's person record: reuse an exact name and email match, else create
 * one (02 §5.3: emails aren't unique, families share them).
 */
export async function findOrCreatePerson(person: { firstName: string; lastName: string; email: string; phone?: string | null; locale: "en" | "es" }): Promise<string> {
  const { data: sameEmail, error } = await db().from("people").select("id, first_name, last_name").eq("email", person.email).limit(50);
  if (error) fail("find person", error);
  const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;
  const existing = (sameEmail ?? []).find((p) => same(p.first_name, person.firstName) && same(p.last_name, person.lastName));
  const now = new Date().toISOString();
  if (existing) {
    await db()
      .from("people")
      .update({ last_activity_at: now, ...(person.phone ? { phone: person.phone } : {}) })
      .eq("id", existing.id);
    return existing.id;
  }
  const { data, error: insertError } = await db()
    .from("people")
    .insert({ first_name: person.firstName, last_name: person.lastName, email: person.email, phone: person.phone ?? null, preferred_locale: person.locale, last_activity_at: now })
    .select("id")
    .single<{ id: string }>();
  if (insertError || !data) fail("insert person", insertError);
  return data.id;
}

export async function insertSubscription(row: Omit<SubscriptionRow, "id" | "status"> & { provider: "stripe"; logo_listing_consent?: boolean }): Promise<SubscriptionRow> {
  const { data, error } = await db().from("subscriptions").insert(row).select(SUBSCRIPTION_COLUMNS).single<SubscriptionRow>();
  if (error || !data) fail("insert subscription", error);
  return data;
}
