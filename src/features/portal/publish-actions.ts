"use server";

import { revalidatePath } from "next/cache";
import { markFacebookPosted, publishEventbrite, publishWebsite, PublishError, unpublishEventbrite, unpublishWebsite } from "@/lib/events/publishing";
import type { Platform } from "@/lib/events/editor-schema";
import { PermissionError } from "@/lib/permissions";
import { createLogger } from "@/lib/platform/log";

const log = createLogger("portal.publish");

export type PublishResult = { ok: true } | { ok: false; error: "denied" | "notReady" | "notConnected" | "platformFailed" | "failed" };

/** Publish or take down one platform (slice 5.4). events.publish; every change is audited. */
export async function setPublished(eventId: string, platform: Platform, publish: boolean): Promise<PublishResult> {
  try {
    if (platform === "website") await (publish ? publishWebsite(eventId) : unpublishWebsite(eventId));
    else if (platform === "eventbrite") await (publish ? publishEventbrite(eventId) : unpublishEventbrite(eventId));
    else await markFacebookPosted(eventId, publish);
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionError) return { ok: false, error: "denied" };
    if (error instanceof PublishError) return { ok: false, error: error.code };
    log.error("publish failed", { error });
    return { ok: false, error: "failed" };
  } finally {
    revalidatePath(`/staff/events/${eventId}`);
    revalidatePath("/staff/events");
  }
}
