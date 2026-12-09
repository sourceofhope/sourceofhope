import "server-only";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db/client";
import { PAGE_SIZE } from "./ops";
import { settleInquiry, type InquiryFilter, type InquiryStatus, type InquiryType } from "./inquiry-rules";

/*
 * The inquiries queue (slice 7.2, inquiries.manage): planned-giving and
 * sponsor inquiries with a status, an owner and staff notes. Status and
 * owner changes, and notes, are audited (02 §7).
 */

export class InquiryError extends Error {
  constructor(readonly code: "not_found" | "not_an_owner" | "unchanged") {
    super(code);
  }
}

type Contact = { first_name: string; last_name: string; email: string | null; phone: string | null } | null;

export type InquiryListRow = {
  id: string;
  type: InquiryType;
  status: InquiryStatus;
  name: string | null;
  email: string | null;
  phone: string | null;
  preferredContact: "email" | "phone" | null;
  businessName: string | null;
  tierKey: string | null;
  owner: string | null;
  createdAt: string;
};

type InquiryRecord = {
  id: string;
  type: InquiryType;
  status: InquiryStatus;
  preferred_contact: "email" | "phone" | null;
  message: string | null;
  business_name: string | null;
  tier_key: string | null;
  logo_listing_consent: boolean | null;
  owner_staff_id: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  landing_path: string | null;
  created_at: string;
  closed_at: string | null;
  people: Contact;
  staff_users: { name: string } | null;
};

const SELECT =
  "id, type, status, preferred_contact, message, business_name, tier_key, logo_listing_consent, owner_staff_id, utm_source, utm_medium, utm_campaign, utm_content, landing_path, created_at, closed_at, people (first_name, last_name, email, phone), staff_users!inquiries_owner_staff_id_fkey (name)";

const fullName = (c: Contact) => (c ? `${c.first_name} ${c.last_name}`.trim() : null);

function toRow(r: InquiryRecord): InquiryListRow {
  return {
    id: r.id,
    type: r.type,
    status: r.status,
    name: fullName(r.people),
    email: r.people?.email ?? null,
    phone: r.people?.phone ?? null,
    preferredContact: r.preferred_contact,
    businessName: r.business_name,
    tierKey: r.tier_key,
    owner: r.staff_users?.name ?? null,
    createdAt: r.created_at,
  };
}

/** One page of the queue: oldest open first, so nothing waits at the bottom; closed ones newest first. */
export async function listInquiries(options: { filter: InquiryFilter; type: InquiryType | null; mine: string | null; page: number }): Promise<{ rows: InquiryListRow[]; total: number }> {
  let query = db().from("inquiries").select(SELECT, { count: "exact" });
  if (options.filter === "open") query = query.neq("status", "closed");
  else if (options.filter !== "all") query = query.eq("status", options.filter);
  if (options.type) query = query.eq("type", options.type);
  if (options.mine) query = query.eq("owner_staff_id", options.mine);
  const start = (options.page - 1) * PAGE_SIZE;
  const oldestFirst = options.filter !== "closed" && options.filter !== "all";
  const { data, count, error } = await query
    .order("created_at", { ascending: oldestFirst })
    .order("id")
    .range(start, start + PAGE_SIZE - 1)
    .returns<InquiryRecord[]>();
  if (error) throw new Error(`inquiries: ${error.message}`);
  return { rows: (data ?? []).map(toRow), total: count ?? 0 };
}

export type InquiryDetail = InquiryListRow & {
  ownerId: string | null;
  message: string | null;
  logoListingConsent: boolean | null;
  attribution: { source: string | null; medium: string | null; campaign: string | null; content: string | null; landingPath: string | null };
  closedAt: string | null;
  notes: { id: string; body: string; author: string | null; createdAt: string }[];
};

export async function getInquiry(id: string): Promise<InquiryDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: r, error } = await db().from("inquiries").select(SELECT).eq("id", id).maybeSingle<InquiryRecord>();
  if (error) throw new Error(`inquiry: ${error.message}`);
  if (!r) return null;
  const { data: notes, error: notesError } = await db()
    .from("inquiry_notes")
    .select("id, body, created_at, staff_users (name)")
    .eq("inquiry_id", id)
    .order("created_at", { ascending: true })
    .returns<{ id: string; body: string; created_at: string; staff_users: { name: string } | null }[]>();
  if (notesError) throw new Error(`inquiry notes: ${notesError.message}`);
  return {
    ...toRow(r),
    ownerId: r.owner_staff_id,
    message: r.message,
    logoListingConsent: r.logo_listing_consent,
    attribution: { source: r.utm_source, medium: r.utm_medium, campaign: r.utm_campaign, content: r.utm_content, landingPath: r.landing_path },
    closedAt: r.closed_at,
    notes: (notes ?? []).map((n) => ({ id: n.id, body: n.body, author: n.staff_users?.name ?? null, createdAt: n.created_at })),
  };
}

/** Who can own an inquiry: active staff who can work the queue. */
export async function inquiryOwners(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await db()
    .from("staff_users")
    .select("id, name, is_admin, staff_permissions!staff_permissions_staff_id_fkey (permission_key)")
    .eq("active", true)
    .order("name");
  if (error) throw new Error(`inquiry owners: ${error.message}`);
  return (data ?? [])
    .filter((s) => s.is_admin || s.staff_permissions.some((p) => p.permission_key === "inquiries.manage"))
    .map((s) => ({ id: s.id, name: s.name }));
}

/** Change status and owner together; audited with both sides. */
export async function updateInquiry(input: { staffId: string; inquiryId: string; status: InquiryStatus; ownerId: string | null }): Promise<{ status: InquiryStatus; ownerId: string | null }> {
  const { data: current, error } = await db().from("inquiries").select("status, owner_staff_id").eq("id", input.inquiryId).maybeSingle();
  if (error) throw new Error(`inquiry: ${error.message}`);
  if (!current) throw new InquiryError("not_found");
  if (input.ownerId && !(await inquiryOwners()).some((o) => o.id === input.ownerId)) throw new InquiryError("not_an_owner");
  const next = settleInquiry({ status: input.status, ownerId: input.ownerId });
  if (next.status === current.status && next.ownerId === current.owner_staff_id) throw new InquiryError("unchanged");
  const { error: updateError } = await db()
    .from("inquiries")
    .update({ status: next.status, owner_staff_id: next.ownerId, updated_at: new Date().toISOString() })
    .eq("id", input.inquiryId);
  if (updateError) throw new Error(`update inquiry: ${updateError.message}`);
  await audit({
    actorStaffId: input.staffId,
    action: "inquiry.update",
    targetType: "inquiry",
    targetId: input.inquiryId,
    before: { status: current.status, ownerId: current.owner_staff_id },
    after: next,
  });
  return next;
}

/** Add a staff note. The audit records that a note was added, not what it says. */
export async function addInquiryNote(input: { staffId: string; inquiryId: string; body: string }): Promise<string> {
  const { data: exists, error } = await db().from("inquiries").select("id").eq("id", input.inquiryId).maybeSingle();
  if (error) throw new Error(`inquiry: ${error.message}`);
  if (!exists) throw new InquiryError("not_found");
  const { data, error: insertError } = await db()
    .from("inquiry_notes")
    .insert({ inquiry_id: input.inquiryId, staff_id: input.staffId, body: input.body })
    .select("id")
    .single();
  if (insertError || !data) throw new Error(`inquiry note: ${insertError?.message}`);
  await audit({ actorStaffId: input.staffId, action: "inquiry.note", targetType: "inquiry", targetId: input.inquiryId, after: { noteId: data.id } });
  return data.id;
}
