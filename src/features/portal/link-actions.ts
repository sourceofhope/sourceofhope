"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { PLACEMENTS } from "@/lib/campaign-links";
import { db } from "@/lib/db/client";
import { PermissionError } from "@/lib/permissions";

const schema = z.object({
  eventId: z.uuid().nullable(),
  placement: z.enum(PLACEMENTS),
  url: z.url().max(1000),
  utm_source: z.string().regex(/^[a-z0-9_]{1,80}$/),
  utm_medium: z.string().regex(/^[a-z0-9_]{1,40}$/),
  utm_campaign: z.string().regex(/^[a-z0-9_]{1,80}$/),
  utm_content: z
    .string()
    .regex(/^[a-z0-9_]{1,60}$/)
    .optional(),
});

/** Keep a generated link in the list (slice 5.5). events.publish. */
export async function saveCampaignLink(input: z.input<typeof schema>): Promise<{ ok: boolean }> {
  try {
    const { staff } = await requirePermission("events.publish");
    const parsed = schema.safeParse(input);
    if (!parsed.success) return { ok: false };
    const { eventId, ...rest } = parsed.data;
    const { error } = await db()
      .from("campaign_links")
      .insert({ ...rest, event_id: eventId, created_by: staff.id });
    if (error) return { ok: false };
    revalidatePath("/staff/events", "layout");
    revalidatePath("/staff/toolbox/links");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false };
    throw error;
  }
}
