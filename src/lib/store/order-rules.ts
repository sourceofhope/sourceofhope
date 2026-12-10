/*
 * Store orders (slice 7.3): statuses from 02 §4, what staff can move an
 * order to, and how each provider's payload becomes contact and shipping
 * fields. Pure, so the rules are tested without a database or provider.
 * Only names, contact and shipping are kept; never card, bank or PayPal
 * account data.
 */

export const STORE_STATUSES = ["pending", "paid", "processing", "fulfilled", "canceled", "refunded"] as const;
export type StoreStatus = (typeof STORE_STATUSES)[number];

/** The list opens on what still needs packing or shipping. */
export const STORE_FILTERS = ["to_fulfill", ...STORE_STATUSES, "all"] as const;
export type StoreFilter = (typeof STORE_FILTERS)[number];

export function parseStoreFilter(value: string | undefined): StoreFilter {
  return (STORE_FILTERS as readonly string[]).includes(value ?? "") ? (value as StoreFilter) : "to_fulfill";
}

/**
 * Where staff can move an order. Paid and refunded come only from the
 * payment provider; canceling a paid order doesn't refund it (that's done
 * in Stripe or PayPal, and the refund arrives by webhook).
 */
const STAFF_MOVES: Record<StoreStatus, StoreStatus[]> = {
  pending: ["canceled"],
  paid: ["processing", "fulfilled", "canceled"],
  processing: ["fulfilled", "canceled"],
  fulfilled: ["processing"],
  canceled: [],
  refunded: [],
};

export function staffMoves(status: StoreStatus): StoreStatus[] {
  return STAFF_MOVES[status] ?? [];
}

export type OrderContact = {
  name: string | null;
  email: string | null;
  phone: string | null;
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

const clean = (value: unknown, max = 200): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, max);
  return trimmed || null;
};

type StripeAddress = { line1?: string | null; line2?: string | null; city?: string | null; state?: string | null; postal_code?: string | null; country?: string | null } | null | undefined;

/** A completed Stripe Checkout Session: the customer, and where to ship. */
export function contactFromStripeSession(session: {
  customer_details?: { name?: string | null; email?: string | null; phone?: string | null } | null;
  collected_information?: { shipping_details?: { name?: string | null; address?: StripeAddress } | null } | null;
  shipping_details?: { name?: string | null; address?: StripeAddress } | null;
}): OrderContact {
  const shipping = session.collected_information?.shipping_details ?? session.shipping_details ?? null;
  const address = shipping?.address ?? null;
  return {
    name: clean(shipping?.name) ?? clean(session.customer_details?.name),
    email: clean(session.customer_details?.email, 320),
    phone: clean(session.customer_details?.phone, 40),
    line1: clean(address?.line1),
    line2: clean(address?.line2),
    city: clean(address?.city),
    state: clean(address?.state),
    postalCode: clean(address?.postal_code, 20),
    country: clean(address?.country, 2),
  };
}

type PayPalAddress = { address_line_1?: string; address_line_2?: string; admin_area_2?: string; admin_area_1?: string; postal_code?: string; country_code?: string };

/** A captured PayPal order: the payer, and the shipping on the first purchase unit. */
export function contactFromPayPalOrder(order: {
  payer?: { name?: { given_name?: string; surname?: string }; email_address?: string; phone?: { phone_number?: { national_number?: string } } };
  purchase_units?: { shipping?: { name?: { full_name?: string }; address?: PayPalAddress } }[];
}): OrderContact {
  const shipping = order.purchase_units?.[0]?.shipping;
  const payerName = [order.payer?.name?.given_name, order.payer?.name?.surname].filter(Boolean).join(" ");
  const address = shipping?.address;
  return {
    name: clean(shipping?.name?.full_name) ?? clean(payerName),
    email: clean(order.payer?.email_address, 320),
    phone: clean(order.payer?.phone?.phone_number?.national_number, 40),
    line1: clean(address?.address_line_1),
    line2: clean(address?.address_line_2),
    city: clean(address?.admin_area_2),
    state: clean(address?.admin_area_1),
    postalCode: clean(address?.postal_code, 20),
    country: clean(address?.country_code, 2),
  };
}

/** A short order number for people: the first eight characters of the id, upper case. */
export const orderNumber = (id: string) => id.replace(/-/g, "").slice(0, 8).toUpperCase();
