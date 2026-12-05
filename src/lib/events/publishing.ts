import "server-only";
import { revalidateTag } from "next/cache";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { EVENTS_TAG } from "@/lib/db/events";
import { env } from "@/lib/env.server";
import { hubSearch } from "@/lib/hub-url";
import { createLogger } from "@/lib/platform/log";
import type { EditorEvent, PublicationStatus } from "./editor";
import { loadEditorEvent } from "./editor";
import { platformProblems, type Platform } from "./editor-schema";
import { eventbriteDescription, publishToEventbrite, unpublishFromEventbrite } from "./eventbrite";
import { zonedToUtc } from "./time";

/*
 * Publishing (slice 5.4, spec §15). Each platform keeps its own status in
 * `event_publications`. A platform that isn't connected never shows
 * Published; failures keep the error and can be retried. Every publish and
 * unpublish is audited.
 */

const log = createLogger("events.publishing");

export type PlatformState = {
  platform: Platform;
  status: PublicationStatus;
  connected: boolean;
  problems: string[];
  externalUrl: string | null;
  lastError: string | null;
};

export function eventbriteConfig() {
  const { EVENTBRITE_TOKEN, EVENTBRITE_ORGANIZATION_ID } = env();
  return EVENTBRITE_TOKEN && EVENTBRITE_ORGANIZATION_ID ? { token: EVENTBRITE_TOKEN, organizationId: EVENTBRITE_ORGANIZATION_ID } : null;
}

export function publishingState(event: EditorEvent): PlatformState[] {
  const problems = platformProblems(event.form);
  const website: PlatformState = {
    platform: "website",
    status: event.status === "published" ? "published" : "not_published",
    connected: true,
    problems: problems.website,
    externalUrl: null,
    lastError: null,
  };
  const others = (["eventbrite", "facebook_packet"] as const).map((platform): PlatformState => {
    const stored = event.publications[platform];
    const connected = platform === "facebook_packet" || eventbriteConfig() !== null;
    return {
      platform,
      // Never "Published" for a platform that isn't connected.
      status: connected ? (stored?.status ?? "not_published") : "not_published",
      connected,
      problems: problems[platform],
      externalUrl: stored?.externalUrl ?? null,
      lastError: stored?.lastError ?? null,
    };
  });
  return [website, ...others];
}

async function setPublication(eventId: string, platform: Platform, values: { status: PublicationStatus; external_id?: string | null; external_url?: string | null; last_error?: string | null; last_published_at?: string | null }) {
  const { error } = await db().from("event_publications").upsert({ event_id: eventId, platform, ...values }, { onConflict: "event_id,platform" });
  if (error) throw new Error(`publication: ${error.message}`);
}

async function loadForPublishing(eventId: string) {
  const event = await loadEditorEvent(eventId);
  if (!event) throw new Error("event not found");
  return event;
}

export class PublishError extends Error {
  constructor(readonly code: "notReady" | "notConnected" | "platformFailed") {
    super(code);
    this.name = "PublishError";
  }
}

export async function publishWebsite(eventId: string) {
  const { staff } = await requirePermission("events.publish");
  const event = await loadForPublishing(eventId);
  if (platformProblems(event.form).website.length) throw new PublishError("notReady");
  const now = new Date().toISOString();
  const { error } = await db().from("events").update({ status: "published", published_at: now }).eq("id", eventId);
  if (error) throw new Error(`publish: ${error.message}`);
  await setPublication(eventId, "website", { status: "published", last_published_at: now, last_error: null });
  await audit({ actorStaffId: staff.id, action: "event.publish", targetType: "event", targetId: eventId, before: { status: event.status }, after: { status: "published", platform: "website" } });
  revalidateTag(EVENTS_TAG, { expire: 0 });
}

export async function unpublishWebsite(eventId: string) {
  const { staff } = await requirePermission("events.publish");
  const event = await loadForPublishing(eventId);
  const { error } = await db().from("events").update({ status: "draft" }).eq("id", eventId);
  if (error) throw new Error(`unpublish: ${error.message}`);
  await setPublication(eventId, "website", { status: "not_published" });
  await audit({ actorStaffId: staff.id, action: "event.unpublish", targetType: "event", targetId: eventId, before: { status: event.status }, after: { status: "draft", platform: "website" } });
  revalidateTag(EVENTS_TAG, { expire: 0 });
}

export async function publishEventbrite(eventId: string) {
  const { staff } = await requirePermission("events.publish");
  const config = eventbriteConfig();
  if (!config) throw new PublishError("notConnected");
  const event = await loadForPublishing(eventId);
  if (platformProblems(event.form).eventbrite.length) throw new PublishError("notReady");
  const f = event.form;
  const site = env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org";
  const signUpUrl = f.shifts.length ? `${site}/events${hubSearch({ action: "volunteer", event: f.slug, step: "shift" })}&utm_source=eventbrite&utm_medium=event_page&utm_campaign=${f.slug.replace(/-/g, "_")}` : null;
  const detailsUrl = `${site}/events${hubSearch({ action: "event", event: f.slug })}`;
  const { data: stored } = await db().from("event_publications").select("external_id").eq("event_id", eventId).eq("platform", "eventbrite").maybeSingle();

  await setPublication(eventId, "eventbrite", { status: "publishing" });
  try {
    const result = await publishToEventbrite(config, {
      externalId: stored?.external_id ?? null,
      title: f.title,
      summary: f.summary,
      descriptionHtml: eventbriteDescription({ summary: f.summary, description: f.description, signUpUrl, detailsUrl }),
      startUtc: zonedToUtc(f.date, f.startTime),
      endUtc: zonedToUtc(f.date, f.endTime),
      timezone: "America/Chicago",
      venueName: f.venueName || null,
      address: f.address || null,
      capacity: f.shifts.reduce((sum, s) => sum + s.capacity, 0) || 500,
      // RSVPs close at our cutoff, like our own sign-up.
      salesEndUtc: f.shifts.length ? new Date(new Date(zonedToUtc(f.date, f.startTime)).getTime() - f.cutoffHours * 3_600_000).toISOString() : null,
    });
    await setPublication(eventId, "eventbrite", { status: "published", external_id: result.id, external_url: result.url, last_error: null, last_published_at: new Date().toISOString() });
    await audit({ actorStaffId: staff.id, action: "event.publish", targetType: "event", targetId: eventId, after: { platform: "eventbrite", externalId: result.id } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log.error("eventbrite publish failed", { error: message });
    await setPublication(eventId, "eventbrite", { status: "failed", last_error: message.slice(0, 300) });
    throw new PublishError("platformFailed");
  }
}

export async function unpublishEventbrite(eventId: string) {
  const { staff } = await requirePermission("events.publish");
  const config = eventbriteConfig();
  if (!config) throw new PublishError("notConnected");
  const { data: stored } = await db().from("event_publications").select("external_id").eq("event_id", eventId).eq("platform", "eventbrite").maybeSingle();
  if (!stored?.external_id) return;
  try {
    await unpublishFromEventbrite(config, stored.external_id);
    await setPublication(eventId, "eventbrite", { status: "not_published", last_error: null });
    await audit({ actorStaffId: staff.id, action: "event.unpublish", targetType: "event", targetId: eventId, after: { platform: "eventbrite" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await setPublication(eventId, "eventbrite", { status: "failed", last_error: message.slice(0, 300) });
    throw new PublishError("platformFailed");
  }
}

/** The Facebook packet is posted by hand (02 §6); staff mark it here once it's live. */
export async function markFacebookPosted(eventId: string, posted: boolean) {
  const { staff } = await requirePermission("events.publish");
  const event = await loadForPublishing(eventId);
  if (posted && platformProblems(event.form).facebook_packet.length) throw new PublishError("notReady");
  await setPublication(eventId, "facebook_packet", posted ? { status: "published", last_published_at: new Date().toISOString(), last_error: null } : { status: "not_published" });
  await audit({ actorStaffId: staff.id, action: posted ? "event.publish" : "event.unpublish", targetType: "event", targetId: eventId, after: { platform: "facebook_packet" } });
}
