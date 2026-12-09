"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { addInquiryNote, InquiryError, updateInquiry } from "@/lib/giving/inquiry-queue";
import { INQUIRY_STATUSES, NOTE_MAX } from "@/lib/giving/inquiry-rules";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";

/* Inquiries queue actions (slice 7.2). Each checks inquiries.manage on the server (02 §7). */

const log = createLogger("portal.inquiries");

export type InquiryActionError = "denied" | "invalid" | "failed" | "not_found" | "not_an_owner" | "unchanged" | "note_required";
export type InquiryResult = { ok: true } | { ok: false; error: InquiryActionError };

async function run(inquiryId: string, fn: (staffId: string) => Promise<unknown>): Promise<InquiryResult> {
  try {
    const { staff } = await requirePermission("inquiries.manage");
    await fn(staff.id);
    revalidatePath("/staff/inquiries", "layout");
    revalidatePath("/staff");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    if (error instanceof InquiryError) return { ok: false, error: error.code };
    log.error("inquiry action failed", { inquiryId, error });
    return { ok: false, error: "failed" };
  }
}

const change = z.object({ inquiryId: z.uuid(), status: z.enum(INQUIRY_STATUSES), ownerId: z.uuid().nullable() });

export async function saveInquiry(input: { inquiryId: string; status: string; ownerId: string | null }): Promise<InquiryResult> {
  const parsed = change.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return run(parsed.data.inquiryId, (staffId) => updateInquiry({ staffId, ...parsed.data }));
}

export async function addNote(inquiryId: string, body: string): Promise<InquiryResult> {
  if (!z.uuid().safeParse(inquiryId).success) return { ok: false, error: "invalid" };
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) return { ok: false, error: "note_required" };
  if (text.length > NOTE_MAX) return { ok: false, error: "invalid" };
  return run(inquiryId, (staffId) => addInquiryNote({ staffId, inquiryId, body: text }));
}
