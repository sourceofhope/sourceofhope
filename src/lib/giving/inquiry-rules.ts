/*
 * The inquiries queue (slice 7.2): statuses from 02 §4 and how a change
 * settles. Pure, so the rules are tested without a database.
 */

export const INQUIRY_STATUSES = ["new", "assigned", "contacted", "follow_up", "closed"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_TYPES = ["planned_giving", "business_sponsor"] as const;
export type InquiryType = (typeof INQUIRY_TYPES)[number];

/** The list shows open inquiries unless asked otherwise. */
export const INQUIRY_FILTERS = ["open", ...INQUIRY_STATUSES, "all"] as const;
export type InquiryFilter = (typeof INQUIRY_FILTERS)[number];

export function parseInquiryFilter(value: string | undefined): InquiryFilter {
  return (INQUIRY_FILTERS as readonly string[]).includes(value ?? "") ? (value as InquiryFilter) : "open";
}

export function parseInquiryType(value: string | undefined): InquiryType | null {
  return (INQUIRY_TYPES as readonly string[]).includes(value ?? "") ? (value as InquiryType) : null;
}

export function isInquiryStatus(value: unknown): value is InquiryStatus {
  return (INQUIRY_STATUSES as readonly unknown[]).includes(value);
}

/**
 * What a change becomes. Giving a new inquiry an owner assigns it; taking
 * the owner off an assigned one puts it back to new. Anything else stays
 * as staff chose.
 */
export function settleInquiry(next: { status: InquiryStatus; ownerId: string | null }): { status: InquiryStatus; ownerId: string | null } {
  if (next.status === "new" && next.ownerId) return { status: "assigned", ownerId: next.ownerId };
  if (next.status === "assigned" && !next.ownerId) return { status: "new", ownerId: null };
  return next;
}

export const NOTE_MAX = 2000;
