import "server-only";
import { cache } from "react";
import { db } from "@/lib/db/client";

export type EventHeader = { id: string; title: string; startsAt: string; status: "draft" | "published" | "cancelled" | "archived" };

/** The event an event-workspace page is about, or null when there's no such event. Cached per request. */
export const loadEventHeader = cache(async (id: string): Promise<EventHeader | null> => {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data, error } = await db().from("events").select("id, slug, starts_at, status, event_texts (locale, title)").eq("id", id).maybeSingle();
  if (error) throw new Error(`event header: ${error.message}`);
  if (!data) return null;
  const title = data.event_texts.find((t) => t.locale === "en")?.title ?? data.event_texts[0]?.title ?? data.slug;
  return { id: data.id, title, startsAt: data.starts_at, status: data.status as EventHeader["status"] };
});
