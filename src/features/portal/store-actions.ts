"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/guard";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";
import { STORE_STATUSES } from "@/lib/store/order-rules";
import { moveStoreOrder, StoreOrderError } from "@/lib/store/orders.server";

/* Store Orders actions (slice 7.3). Each checks store.manage on the server (02 §7). */

const log = createLogger("portal.store");

export type StoreActionError = "denied" | "invalid" | "failed" | "not_found" | "not_allowed";
export type StoreResult = { ok: true } | { ok: false; error: StoreActionError };

const move = z.object({ orderId: z.uuid(), to: z.enum(STORE_STATUSES), note: z.string().trim().max(1000).nullable() });

export async function moveOrder(input: { orderId: string; to: string; note: string | null }): Promise<StoreResult> {
  const parsed = move.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const { staff } = await requirePermission("store.manage");
    await moveStoreOrder({ staffId: staff.id, orderId: parsed.data.orderId, to: parsed.data.to, note: parsed.data.note || null });
    revalidatePath("/staff/store", "layout");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    if (error instanceof StoreOrderError) return { ok: false, error: error.code };
    log.error("store action failed", { error });
    return { ok: false, error: "failed" };
  }
}
