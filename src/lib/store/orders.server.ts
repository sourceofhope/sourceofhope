import "server-only";
import { audit } from "@/lib/audit";
import { db, isDatabaseConfigured } from "@/lib/db/client";
import { PAGE_SIZE } from "@/lib/giving/ops";
import { toCents, type StoreQuote } from "@/lib/store-pricing";
import type { StoreOrderRepo } from "./order-events";
import { staffMoves, type OrderContact, type StoreFilter, type StoreStatus } from "./order-rules";

/*
 * Store orders in Postgres (slice 7.3, store.manage). Checkout records the
 * order and its items before taking payment; the payment webhooks move it
 * to paid or refunded; staff move it through fulfillment, audited.
 */

const contactColumns = (c: Partial<OrderContact>) => ({
  contact_name: c.name ?? null,
  contact_email: c.email ?? null,
  contact_phone: c.phone ?? null,
  shipping_line1: c.line1 ?? null,
  shipping_line2: c.line2 ?? null,
  shipping_city: c.city ?? null,
  shipping_state: c.state ?? null,
  shipping_postal_code: c.postalCode ?? null,
  shipping_country: c.country ?? null,
});

/**
 * Record a store order as checkout creates it. Without a database the store
 * still works as before; with one, the order must be saved before the
 * customer is sent to pay, so no paid order goes unrecorded.
 */
export async function recordStoreOrder(input: { provider: "stripe" | "paypal"; providerRef: string; quote: StoreQuote; contact?: Partial<OrderContact> }): Promise<void> {
  if (!isDatabaseConfigured()) return;
  const q = input.quote;
  const subtotal = toCents(q.subtotal);
  const shipping = toCents(q.shipping);
  const tax = toCents(q.tax);
  const fee = toCents(q.processingFee);
  const { data: order, error } = await db()
    .from("store_orders")
    .insert({
      provider: input.provider,
      provider_ref: input.providerRef,
      status: "pending",
      shipping_method: q.shippingMethod.name,
      subtotal_cents: subtotal,
      shipping_cents: shipping,
      tax_cents: tax,
      fee_cents: fee,
      total_cents: subtotal + shipping + tax + fee,
      ...contactColumns(input.contact ?? {}),
    })
    .select("id")
    .single();
  if (error || !order) throw new Error(`record store order: ${error?.message}`);
  const { error: itemsError } = await db()
    .from("store_order_items")
    .insert(q.lines.map((line) => ({ order_id: order.id, product_id: line.id, title: line.name, size: line.size ?? null, quantity: line.quantity, unit_price_cents: toCents(line.unitPrice) })));
  if (itemsError) throw new Error(`record store order items: ${itemsError.message}`);
}

export function postgresStoreOrderRepo(): StoreOrderRepo {
  const find = async (column: "provider_ref" | "payment_ref", provider: string, ref: string) => {
    const { data, error } = await db().from("store_orders").select("id, status, total_cents").eq("provider", provider).eq(column, ref).maybeSingle();
    if (error) throw new Error(`find store order: ${error.message}`);
    return data ? { id: data.id, status: data.status as StoreStatus, totalCents: data.total_cents } : null;
  };
  return {
    findByProviderRef: (provider, ref) => find("provider_ref", provider, ref),
    findByPaymentRef: (provider, ref) => find("payment_ref", provider, ref),
    async markPaid(id, paymentRef, contact) {
      const { data: current, error } = await db().from("store_orders").select("*").eq("id", id).single();
      if (error || !current) throw new Error(`store order: ${error?.message}`);
      // Fill only what checkout didn't already record.
      const filled = Object.fromEntries(
        Object.entries(contact ? contactColumns(contact) : {}).filter(([key, value]) => value !== null && current[key as keyof typeof current] === null),
      );
      const now = new Date().toISOString();
      const { error: updateError } = await db()
        .from("store_orders")
        .update({ ...filled, status: "paid", payment_ref: paymentRef, paid_at: now, updated_at: now })
        .eq("id", id);
      if (updateError) throw new Error(`mark store order paid: ${updateError.message}`);
    },
    async setStatus(id, status) {
      const { error } = await db().from("store_orders").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw new Error(`store order status: ${error.message}`);
    },
  };
}

export type StoreOrderRow = {
  id: string;
  provider: "stripe" | "paypal";
  providerRef: string;
  paymentRef: string | null;
  status: StoreStatus;
  name: string | null;
  email: string | null;
  totalCents: number;
  itemCount: number;
  createdAt: string;
  paidAt: string | null;
};

type OrderRecord = {
  id: string;
  provider: "stripe" | "paypal";
  provider_ref: string;
  payment_ref: string | null;
  status: StoreStatus;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  shipping_line1: string | null;
  shipping_line2: string | null;
  shipping_city: string | null;
  shipping_state: string | null;
  shipping_postal_code: string | null;
  shipping_country: string | null;
  shipping_method: string | null;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  fee_cents: number;
  total_cents: number;
  created_at: string;
  paid_at: string | null;
  fulfilled_at: string | null;
  staff_note: string | null;
  store_order_items: { id: string; product_id: string; title: string; size: string | null; quantity: number; unit_price_cents: number }[];
  staff_users: { name: string } | null;
};

const SELECT =
  "id, provider, provider_ref, payment_ref, status, contact_name, contact_email, contact_phone, shipping_line1, shipping_line2, shipping_city, shipping_state, shipping_postal_code, shipping_country, shipping_method, subtotal_cents, shipping_cents, tax_cents, fee_cents, total_cents, created_at, paid_at, fulfilled_at, staff_note, store_order_items (id, product_id, title, size, quantity, unit_price_cents), staff_users!store_orders_fulfilled_by_fkey (name)";

/** One page of orders. Orders to fulfill come oldest first, so the next to ship is at the top. */
export async function listStoreOrders(options: { filter: StoreFilter; page: number }): Promise<{ rows: StoreOrderRow[]; total: number; toFulfill: number }> {
  let query = db().from("store_orders").select(SELECT, { count: "exact" });
  if (options.filter === "to_fulfill") query = query.in("status", ["paid", "processing"]);
  else if (options.filter !== "all") query = query.eq("status", options.filter);
  const start = (options.page - 1) * PAGE_SIZE;
  const [{ data, count, error }, waiting] = await Promise.all([
    query
      .order("created_at", { ascending: options.filter === "to_fulfill" })
      .order("id")
      .range(start, start + PAGE_SIZE - 1)
      .returns<OrderRecord[]>(),
    db().from("store_orders").select("id", { count: "exact", head: true }).in("status", ["paid", "processing"]),
  ]);
  if (error) throw new Error(`store orders: ${error.message}`);
  return {
    total: count ?? 0,
    toFulfill: waiting.count ?? 0,
    rows: (data ?? []).map((o) => ({
      id: o.id,
      provider: o.provider,
      providerRef: o.provider_ref,
      paymentRef: o.payment_ref,
      status: o.status,
      name: o.contact_name,
      email: o.contact_email,
      totalCents: o.total_cents,
      itemCount: o.store_order_items.reduce((sum, item) => sum + item.quantity, 0),
      createdAt: o.created_at,
      paidAt: o.paid_at,
    })),
  };
}

export type StoreOrderDetail = StoreOrderRow & {
  phone: string | null;
  address: string[];
  shippingMethod: string | null;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  feeCents: number;
  fulfilledAt: string | null;
  fulfilledBy: string | null;
  staffNote: string | null;
  items: { id: string; title: string; size: string | null; quantity: number; unitPriceCents: number }[];
};

export async function getStoreOrder(id: string): Promise<StoreOrderDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: o, error } = await db().from("store_orders").select(SELECT).eq("id", id).maybeSingle<OrderRecord>();
  if (error) throw new Error(`store order: ${error.message}`);
  if (!o) return null;
  const cityLine = [[o.shipping_city, o.shipping_state].filter(Boolean).join(", "), o.shipping_postal_code].filter(Boolean).join(" ");
  return {
    id: o.id,
    provider: o.provider,
    providerRef: o.provider_ref,
    paymentRef: o.payment_ref,
    status: o.status,
    name: o.contact_name,
    email: o.contact_email,
    phone: o.contact_phone,
    totalCents: o.total_cents,
    itemCount: o.store_order_items.reduce((sum, item) => sum + item.quantity, 0),
    createdAt: o.created_at,
    paidAt: o.paid_at,
    address: [o.shipping_line1, o.shipping_line2, cityLine, o.shipping_country].filter((line): line is string => Boolean(line)),
    shippingMethod: o.shipping_method,
    subtotalCents: o.subtotal_cents,
    shippingCents: o.shipping_cents,
    taxCents: o.tax_cents,
    feeCents: o.fee_cents,
    fulfilledAt: o.fulfilled_at,
    fulfilledBy: o.staff_users?.name ?? null,
    staffNote: o.staff_note,
    items: o.store_order_items.map((item) => ({ id: item.id, title: item.title, size: item.size, quantity: item.quantity, unitPriceCents: item.unit_price_cents })),
  };
}

export class StoreOrderError extends Error {
  constructor(readonly code: "not_found" | "not_allowed") {
    super(code);
  }
}

/** Move an order through fulfillment (or cancel it), with an optional note; audited. */
export async function moveStoreOrder(input: { staffId: string; orderId: string; to: StoreStatus; note: string | null }): Promise<void> {
  const { data: current, error } = await db().from("store_orders").select("status, staff_note").eq("id", input.orderId).maybeSingle();
  if (error) throw new Error(`store order: ${error.message}`);
  if (!current) throw new StoreOrderError("not_found");
  const from = current.status as StoreStatus;
  if (!staffMoves(from).includes(input.to)) throw new StoreOrderError("not_allowed");
  const now = new Date().toISOString();
  const fulfilled = input.to === "fulfilled" ? { fulfilled_at: now, fulfilled_by: input.staffId } : from === "fulfilled" ? { fulfilled_at: null, fulfilled_by: null } : {};
  // Only the expected status is moved, so two people can't both act on one order.
  const { data: moved, error: updateError } = await db()
    .from("store_orders")
    .update({ status: input.to, ...fulfilled, ...(input.note ? { staff_note: input.note } : {}), updated_at: now })
    .eq("id", input.orderId)
    .eq("status", from)
    .select("id");
  if (updateError) throw new Error(`move store order: ${updateError.message}`);
  if (!moved?.length) throw new StoreOrderError("not_allowed");
  await audit({
    actorStaffId: input.staffId,
    action: "store_order.status",
    targetType: "store_order",
    targetId: input.orderId,
    before: { status: from },
    after: { status: input.to, ...(input.note ? { note: true } : {}) },
  });
}
