"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { EVENTS_TAG } from "@/lib/db/events";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";

/* An event's photos (design review 2026-12-12). events.manage; each change is audited and refreshes the program's albums. */

const log = createLogger("portal.photos");
const ASSET = /^image-[a-f0-9]+-\d+x\d+-[a-z0-9]+$/;

export type PhotoResult = { ok: true } | { ok: false; error: "denied" | "invalid" | "failed" };

async function run(eventId: string, fn: (staffId: string) => Promise<{ action: string; targetId: string; after?: Record<string, unknown> }>): Promise<PhotoResult> {
  try {
    const { staff } = await requirePermission("events.manage");
    const entry = await fn(staff.id);
    await audit({ actorStaffId: staff.id, action: entry.action, targetType: "event", targetId: eventId, after: { photo: entry.targetId, ...entry.after } });
    revalidateTag(EVENTS_TAG, { expire: 0 });
    revalidatePath(`/staff/events/${eventId}/photos`);
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    log.error("photo action failed", { error });
    return { ok: false, error: "failed" };
  }
}

const addSchema = z.object({ eventId: z.uuid(), assetIds: z.array(z.string().regex(ASSET)).min(1).max(50), consentCleared: z.boolean() });

/** Photos just uploaded to Sanity, added after the event's others. */
export async function addPhotos(input: z.input<typeof addSchema>): Promise<PhotoResult> {
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { eventId, assetIds, consentCleared } = parsed.data;
  return run(eventId, async (staffId) => {
    const { count } = await db().from("event_photos").select("id", { count: "exact", head: true }).eq("event_id", eventId);
    const rows = assetIds.map((asset_id, i) => ({ event_id: eventId, asset_id, alt: "", position: (count ?? 0) + i, consent_cleared: consentCleared, created_by: staffId }));
    const { error } = await db().from("event_photos").upsert(rows, { onConflict: "event_id,asset_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { action: "event.photos.add", targetId: assetIds.join(","), after: { count: assetIds.length, consentCleared } };
  });
}

const saveSchema = z.object({ eventId: z.uuid(), photoId: z.uuid(), alt: z.string().trim().max(200), consentCleared: z.boolean() });

export async function savePhoto(input: z.input<typeof saveSchema>): Promise<PhotoResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { eventId, photoId, alt, consentCleared } = parsed.data;
  return run(eventId, async () => {
    const { error } = await db().from("event_photos").update({ alt, consent_cleared: consentCleared }).eq("id", photoId).eq("event_id", eventId);
    if (error) throw new Error(error.message);
    return { action: "event.photos.update", targetId: photoId, after: { consentCleared } };
  });
}

export async function removePhoto(input: { eventId: string; photoId: string }): Promise<PhotoResult> {
  const parsed = z.object({ eventId: z.uuid(), photoId: z.uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { eventId, photoId } = parsed.data;
  return run(eventId, async () => {
    const { error } = await db().from("event_photos").delete().eq("id", photoId).eq("event_id", eventId);
    if (error) throw new Error(error.message);
    return { action: "event.photos.remove", targetId: photoId };
  });
}
