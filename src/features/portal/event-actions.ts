"use server";

import { revalidatePath } from "next/cache";
import { EditorError, saveEvent } from "@/lib/events/editor";
import type { EventForm } from "@/lib/events/editor-schema";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";

const log = createLogger("portal.events");

export type SaveResult = { ok: true; id: string } | { ok: false; error: "denied" | "slugTaken" | "shiftHasSignups" | "notFound" | "invalid" | "failed" };

/** Save the event editor's form (slice 5.3). events.manage; validated again on the server. */
export async function saveEventAction(form: EventForm, id: string | null): Promise<SaveResult> {
  try {
    const saved = await saveEvent(form, id);
    revalidatePath("/staff/events", "layout");
    revalidatePath("/staff");
    return { ok: true, id: saved };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    if (error instanceof EditorError) return { ok: false, error: error.code };
    log.error("event save failed", { error });
    return { ok: false, error: "failed" };
  }
}
