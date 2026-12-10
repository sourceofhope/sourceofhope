import "server-only";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { createLogger } from "@/lib/platform/log";
import { getPayPalOrder, isPayPalConfigured } from "./paypal";
import {
  comparePayment,
  compareStoreOrder,
  compareSubscription,
  fromCheckoutSession,
  fromInvoice,
  fromPaymentIntent,
  fromPayPalOrder,
  planDriftSync,
  type Checked,
  type DriftSource,
  type OpenDrift,
  type TheirPayment,
} from "./reconcile-rules";
import { stripe } from "./stripe";
import { subscriptionStatus } from "./webhook";

/*
 * reconcile-payments (slice 7.5), part of the daily job. Compares recent
 * payments, live subscriptions and recent store orders with Stripe and
 * PayPal, and keeps payment_drift in step: the Overview lists what's open.
 *
 * Bounded so it fits the daily run: records changed in the last week plus
 * any with open differences, a cap per kind, and a time budget. A provider
 * error on one record is counted and that record is tried again tomorrow;
 * it never fails the job. A provider that isn't configured is skipped.
 */

const log = createLogger("reconcile");

const WINDOW_DAYS = 7;
const LIMITS = { payment: 60, subscription: 30, store_order: 30 } as const;
const CONCURRENCY = 4;
const BUDGET_MS = 20_000;

type Provider = "stripe" | "paypal";
type Task = { source: DriftSource; recordId: string; provider: Provider; providerRef: string; check: () => Promise<Checked["drift"]> };

const isMissing = (error: unknown) => typeof error === "object" && error !== null && (error as { code?: string }).code === "resource_missing";

async function stripePayment(ref: string): Promise<TheirPayment | null> {
  try {
    if (ref.startsWith("pi_")) return fromPaymentIntent(await stripe().paymentIntents.retrieve(ref, { expand: ["latest_charge"] }));
    if (ref.startsWith("in_")) return fromInvoice(await stripe().invoices.retrieve(ref));
    if (ref.startsWith("cs_")) return fromCheckoutSession(await stripe().checkout.sessions.retrieve(ref));
    return null;
  } catch (error) {
    if (isMissing(error)) return { state: "missing" };
    throw error;
  }
}

async function paypalPayment(orderId: string): Promise<TheirPayment> {
  const order = await getPayPalOrder(orderId);
  return order ? fromPayPalOrder(order) : { state: "missing" };
}

async function stripeSubscription(ref: string) {
  try {
    const sub = await stripe().subscriptions.retrieve(ref);
    const amountCents = sub.items.data.reduce((sum, item) => sum + (item.price.unit_amount ?? 0) * (item.quantity ?? 1), 0);
    return { status: subscriptionStatus(sub.status), amountCents: sub.items.data.length ? amountCents : null };
  } catch (error) {
    if (isMissing(error)) return { status: "missing" as const };
    throw error;
  }
}

async function openDrift(): Promise<OpenDrift[]> {
  const { data, error } = await db().from("payment_drift").select("id, source, record_id, field").is("resolved_at", null).order("last_seen_at");
  if (error) throw new Error(`reconcile open drift: ${error.message}`);
  return (data ?? []) as OpenDrift[];
}

/** Recent rows plus rows with open differences, newest first, capped. */
async function candidates<T extends { id: string }>(source: DriftSource, recent: () => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, byIds: (ids: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, flagged: string[]): Promise<T[]> {
  const [a, b] = await Promise.all([recent(), flagged.length ? byIds(flagged) : Promise.resolve({ data: [] as T[], error: null })]);
  if (a.error || b.error) throw new Error(`reconcile ${source}: ${(a.error ?? b.error)!.message}`);
  // Flagged rows first, so open differences are rechecked; at most twice the cap in all.
  const rows = new Map<string, T>();
  for (const row of [...(b.data ?? []), ...(a.data ?? [])]) if (!rows.has(row.id)) rows.set(row.id, row);
  return [...rows.values()].slice(0, LIMITS[source] * 2);
}

export async function runReconcile(now = new Date()): Promise<Record<string, unknown>> {
  const providers = { stripe: Boolean(env().STRIPE_SECRET_KEY), paypal: isPayPalConfigured() };
  if (!providers.stripe && !providers.paypal) return { skipped: "no payment provider configured" };

  const since = new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString();
  const open = await openDrift();
  // Least recently checked first, so every open difference is rechecked within a few days.
  const flagged = (source: DriftSource) => [...new Set(open.filter((o) => o.source === source).map((o) => o.record_id))].slice(0, LIMITS[source]);
  const on = (provider: Provider) => providers[provider];

  const PAYMENT = "id, provider, provider_ref, status, amount_cents, refunded_cents";
  const payments = await candidates(
    "payment",
    () => db().from("payments").select(PAYMENT).gte("updated_at", since).order("updated_at", { ascending: false }).limit(LIMITS.payment),
    (ids) => db().from("payments").select(PAYMENT).in("id", ids),
    flagged("payment"),
  );
  const SUBSCRIPTION = "id, provider, provider_ref, status, amount_cents";
  const subscriptions = await candidates(
    "subscription",
    () => db().from("subscriptions").select(SUBSCRIPTION).in("status", ["active", "past_due", "incomplete"]).order("updated_at", { ascending: false }).limit(LIMITS.subscription),
    (ids) => db().from("subscriptions").select(SUBSCRIPTION).in("id", ids),
    flagged("subscription"),
  );
  const STORE = "id, provider, provider_ref, payment_ref, status, total_cents";
  const orders = await candidates(
    "store_order",
    () => db().from("store_orders").select(STORE).gte("updated_at", since).order("updated_at", { ascending: false }).limit(LIMITS.store_order),
    (ids) => db().from("store_orders").select(STORE).in("id", ids),
    flagged("store_order"),
  );

  const tasks: Task[] = [];
  for (const p of payments) {
    const provider = p.provider as Provider;
    if (!on(provider)) continue;
    tasks.push({
      source: "payment",
      recordId: p.id,
      provider,
      providerRef: p.provider_ref,
      check: async () => {
        const theirs = provider === "stripe" ? await stripePayment(p.provider_ref) : await paypalPayment(p.provider_ref);
        return theirs ? comparePayment(p, theirs) : [];
      },
    });
  }
  for (const s of subscriptions) {
    // Monthly gifts are Stripe only (02 §6).
    if (s.provider !== "stripe" || !on("stripe")) continue;
    tasks.push({ source: "subscription", recordId: s.id, provider: "stripe", providerRef: s.provider_ref, check: async () => compareSubscription(s, await stripeSubscription(s.provider_ref)) });
  }
  for (const o of orders) {
    const provider = o.provider as Provider;
    if (!on(provider)) continue;
    // Once paid, a Stripe order's PaymentIntent shows refunds; before that, its own reference.
    const ref = provider === "stripe" && o.payment_ref?.startsWith("pi_") ? o.payment_ref : o.provider_ref;
    tasks.push({
      source: "store_order",
      recordId: o.id,
      provider,
      providerRef: ref,
      check: async () => {
        const theirs = provider === "stripe" ? await stripePayment(ref) : await paypalPayment(o.provider_ref);
        return theirs ? compareStoreOrder(o, theirs) : [];
      },
    });
  }

  const started = Date.now();
  const checked: Checked[] = [];
  let errors = 0;
  let deferred = 0;
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      if (Date.now() - started > BUDGET_MS) {
        deferred += 1;
        continue;
      }
      try {
        checked.push({ source: task.source, recordId: task.recordId, provider: task.provider, providerRef: task.providerRef, drift: await task.check() });
      } catch (error) {
        errors += 1;
        log.warn("reconcile check failed", { source: task.source, recordId: task.recordId, error: error instanceof Error ? error.message : String(error) });
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const plan = planDriftSync(checked, open);
  const at = now.toISOString();
  for (const d of plan.insert) {
    const { error } = await db()
      .from("payment_drift")
      .insert({ source: d.source, record_id: d.recordId, provider: d.provider, provider_ref: d.providerRef, field: d.field, ours: d.ours, theirs: d.theirs, first_seen_at: at, last_seen_at: at });
    // 23505: an overlapping run recorded it first.
    if (error && error.code !== "23505") throw new Error(`reconcile insert: ${error.message}`);
  }
  for (const r of plan.refresh) {
    const { error } = await db().from("payment_drift").update({ ours: r.ours, theirs: r.theirs, last_seen_at: at }).eq("id", r.id);
    if (error) throw new Error(`reconcile refresh: ${error.message}`);
  }
  if (plan.resolve.length) {
    const { error } = await db().from("payment_drift").update({ resolved_at: at }).in("id", plan.resolve);
    if (error) throw new Error(`reconcile resolve: ${error.message}`);
  }

  return {
    checked: checked.length,
    found: plan.insert.length,
    stillOpen: plan.refresh.length,
    resolved: plan.resolve.length,
    errors,
    deferred,
    ...(providers.stripe ? {} : { stripe: "not configured" }),
    ...(providers.paypal ? {} : { paypal: "not configured" }),
  };
}
