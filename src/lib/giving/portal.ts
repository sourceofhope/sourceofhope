import "server-only";
import { getGiveContent } from "@/lib/content/loaders";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import {
  ALL_GIVING_KINDS,
  GIVING_KINDS,
  PAGE_SIZE,
  periodRange,
  tierLabel,
  type GivingKind,
  type GivingPeriod,
  type PaymentFilter,
  type SubscriptionFilter,
} from "./ops";

/*
 * What the portal's Giving pages read (slice 7.1, giving.view). Donor name
 * and email come with the rows (02 §8.2); nothing about cards or banks is
 * stored, so nothing is shown.
 */

/** Links go to Stripe's test dashboard unless the key is a live one. */
export function stripeTestMode(): boolean {
  const key = env().STRIPE_SECRET_KEY ?? "";
  return !/^(sk|rk)_live_/.test(key);
}

/** Sponsorship tier names from content, by key; an unknown key reads as words. */
export async function tierNamer(): Promise<(key: string) => string> {
  const names = new Map((await getGiveContent("en")).tiers.map((tier) => [tier.key, tier.name]));
  return (key) => names.get(key) ?? tierLabel(key);
}

type Donor = { first_name: string; last_name: string; email: string | null } | null;
const donorName = (donor: Donor) => (donor ? `${donor.first_name} ${donor.last_name}`.trim() : null);

export type GivingSummary = {
  received_cents: number;
  refunded_cents: number;
  received_count: number;
  recovered_count: number;
  failed_count: number;
  pending_count: number;
};

export type PaymentListRow = {
  id: string;
  provider: string;
  providerRef: string;
  kind: string;
  amountCents: number;
  feeCoveredCents: number;
  refundedCents: number;
  designation: string | null;
  tribute: { type: string; name: string } | null;
  status: string;
  failedAt: string | null;
  createdAt: string;
  subscriptionId: string | null;
  donor: string | null;
  email: string | null;
};

const PAYMENT_SELECT =
  "id, provider, provider_ref, kind, amount_cents, fee_covered_cents, refunded_cents, designation, tribute_type, tribute_name, status, failed_at, created_at, subscription_id, people (first_name, last_name, email)";

type PaymentRecord = {
  id: string;
  provider: string;
  provider_ref: string;
  kind: string;
  amount_cents: number;
  fee_covered_cents: number;
  refunded_cents: number;
  designation: string | null;
  tribute_type: string | null;
  tribute_name: string | null;
  status: string;
  failed_at: string | null;
  created_at: string;
  subscription_id: string | null;
  people: Donor;
};

function toPaymentRow(row: PaymentRecord): PaymentListRow {
  return {
    id: row.id,
    provider: row.provider,
    providerRef: row.provider_ref,
    kind: row.kind,
    amountCents: row.amount_cents,
    feeCoveredCents: row.fee_covered_cents,
    refundedCents: row.refunded_cents,
    designation: row.designation,
    tribute: row.tribute_type && row.tribute_name ? { type: row.tribute_type, name: row.tribute_name } : null,
    status: row.status,
    failedAt: row.failed_at,
    createdAt: row.created_at,
    subscriptionId: row.subscription_id,
    donor: donorName(row.people),
    email: row.people?.email ?? null,
  };
}

/** One page of payments, newest first, and the totals for everything the filters match except status. */
export async function listPayments(options: {
  period: GivingPeriod;
  kind: GivingKind | null;
  status: PaymentFilter | null;
  page: number;
  now: Date;
}): Promise<{ rows: PaymentListRow[]; total: number; summary: GivingSummary; range: { from: string | null; to: string | null } }> {
  const range = periodRange(options.period, options.now);
  const kinds: string[] = options.kind ? [...GIVING_KINDS[options.kind]] : ALL_GIVING_KINDS;
  let query = db().from("payments").select(PAYMENT_SELECT, { count: "exact" }).in("kind", kinds);
  if (range.from) query = query.gte("created_at", range.from);
  if (range.to) query = query.lt("created_at", range.to);
  switch (options.status) {
    case "succeeded":
      query = query.eq("status", "succeeded");
      break;
    case "recovered":
      query = query.in("status", ["succeeded", "refunded", "partially_refunded"]).not("failed_at", "is", null);
      break;
    case "refunded":
      query = query.in("status", ["refunded", "partially_refunded"]);
      break;
    case "failed":
    case "pending":
      query = query.eq("status", options.status);
      break;
  }
  const start = (options.page - 1) * PAGE_SIZE;
  const [{ data, count, error }, summary] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id").range(start, start + PAGE_SIZE - 1).returns<PaymentRecord[]>(),
    db().rpc("giving_summary", { p_kinds: kinds, ...(range.from ? { p_from: range.from } : {}), ...(range.to ? { p_to: range.to } : {}) }),
  ]);
  if (error) throw new Error(`payments: ${error.message}`);
  if (summary.error) throw new Error(`giving summary: ${summary.error.message}`);
  return { rows: (data ?? []).map(toPaymentRow), total: count ?? 0, summary: summary.data as GivingSummary, range };
}

export type SubscriptionTotals = Record<"monthly_gift" | "business_sponsor", Record<SubscriptionFilter, { count: number; monthlyCents: number }>>;

export async function subscriptionTotals(): Promise<SubscriptionTotals> {
  const { data, error } = await db().rpc("subscription_summary");
  if (error) throw new Error(`subscription summary: ${error.message}`);
  const empty = () => ({
    active: { count: 0, monthlyCents: 0 },
    past_due: { count: 0, monthlyCents: 0 },
    canceled: { count: 0, monthlyCents: 0 },
    incomplete: { count: 0, monthlyCents: 0 },
  });
  const totals: SubscriptionTotals = { monthly_gift: empty(), business_sponsor: empty() };
  for (const row of data ?? []) {
    const kind = totals[row.kind as keyof SubscriptionTotals];
    const status = kind?.[row.status as SubscriptionFilter];
    if (status) {
      status.count = row.subscriptions;
      status.monthlyCents = Number(row.monthly_cents);
    }
  }
  return totals;
}

export type SubscriptionListRow = {
  id: string;
  kind: "monthly_gift" | "business_sponsor";
  amountCents: number;
  tierKey: string | null;
  businessName: string | null;
  status: string;
  createdAt: string;
  canceledAt: string | null;
  donor: string | null;
  email: string | null;
  lastPayment: { status: string; failedAt: string | null; createdAt: string } | null;
};

type SubscriptionRecord = {
  id: string;
  provider: string;
  provider_ref: string;
  provider_customer_ref: string | null;
  kind: "monthly_gift" | "business_sponsor";
  amount_cents: number;
  tier_key: string | null;
  business_name: string | null;
  logo_listing_consent: boolean;
  designation: string | null;
  tribute_type: string | null;
  tribute_name: string | null;
  status: string;
  created_at: string;
  canceled_at: string | null;
  people: Donor;
};

const SUBSCRIPTION_SELECT =
  "id, provider, provider_ref, provider_customer_ref, kind, amount_cents, tier_key, business_name, logo_listing_consent, designation, tribute_type, tribute_name, status, created_at, canceled_at, people (first_name, last_name, email)";

/** One page of monthly gifts and sponsorships, newest first, each with its latest payment. */
export async function listSubscriptions(options: {
  kind: "monthly_gift" | "business_sponsor" | null;
  status: SubscriptionFilter | null;
  page: number;
}): Promise<{ rows: SubscriptionListRow[]; total: number }> {
  let query = db().from("subscriptions").select(SUBSCRIPTION_SELECT, { count: "exact" });
  if (options.kind) query = query.eq("kind", options.kind);
  if (options.status) query = query.eq("status", options.status);
  const start = (options.page - 1) * PAGE_SIZE;
  const { data, count, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + PAGE_SIZE - 1)
    .returns<SubscriptionRecord[]>();
  if (error) throw new Error(`subscriptions: ${error.message}`);
  const ids = (data ?? []).map((s) => s.id);
  const latest = new Map<string, SubscriptionListRow["lastPayment"]>();
  if (ids.length) {
    const { data: payments, error: paymentsError } = await db()
      .from("payments")
      .select("subscription_id, status, failed_at, created_at")
      .in("subscription_id", ids)
      .order("created_at", { ascending: false });
    if (paymentsError) throw new Error(`subscription payments: ${paymentsError.message}`);
    for (const p of payments ?? []) {
      if (p.subscription_id && !latest.has(p.subscription_id)) latest.set(p.subscription_id, { status: p.status, failedAt: p.failed_at, createdAt: p.created_at });
    }
  }
  return {
    total: count ?? 0,
    rows: (data ?? []).map((s) => ({
      id: s.id,
      kind: s.kind,
      amountCents: s.amount_cents,
      tierKey: s.tier_key,
      businessName: s.business_name,
      status: s.status,
      createdAt: s.created_at,
      canceledAt: s.canceled_at,
      donor: donorName(s.people),
      email: s.people?.email ?? null,
      lastPayment: latest.get(s.id) ?? null,
    })),
  };
}

export type SubscriptionDetail = {
  id: string;
  provider: string;
  providerRef: string;
  customerRef: string | null;
  kind: "monthly_gift" | "business_sponsor";
  amountCents: number;
  tierKey: string | null;
  businessName: string | null;
  logoListingConsent: boolean;
  designation: string | null;
  tribute: { type: string; name: string } | null;
  status: string;
  createdAt: string;
  canceledAt: string | null;
  donor: string | null;
  email: string | null;
  payments: PaymentListRow[];
};

/** A monthly gift or sponsorship with every payment it has made or tried to make. */
export async function getSubscription(id: string): Promise<SubscriptionDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: s, error } = await db().from("subscriptions").select(SUBSCRIPTION_SELECT).eq("id", id).maybeSingle<SubscriptionRecord>();
  if (error) throw new Error(`subscription: ${error.message}`);
  if (!s) return null;
  const { data: payments, error: paymentsError } = await db()
    .from("payments")
    .select(PAYMENT_SELECT)
    .eq("subscription_id", id)
    .order("created_at", { ascending: false })
    .limit(240)
    .returns<PaymentRecord[]>();
  if (paymentsError) throw new Error(`subscription payments: ${paymentsError.message}`);
  return {
    id: s.id,
    provider: s.provider,
    providerRef: s.provider_ref,
    customerRef: s.provider_customer_ref,
    kind: s.kind,
    amountCents: s.amount_cents,
    tierKey: s.tier_key,
    businessName: s.business_name,
    logoListingConsent: s.logo_listing_consent,
    designation: s.designation,
    tribute: s.tribute_type && s.tribute_name ? { type: s.tribute_type, name: s.tribute_name } : null,
    status: s.status,
    createdAt: s.created_at,
    canceledAt: s.canceled_at,
    donor: donorName(s.people),
    email: s.people?.email ?? null,
    payments: (payments ?? []).map(toPaymentRow),
  };
}
