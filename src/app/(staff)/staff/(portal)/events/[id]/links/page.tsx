import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EventWorkspace, openEventTab } from "@/features/portal/event-workspace";
import { LinkBuilder } from "@/features/portal/link-builder";
import { SavedLinks } from "@/features/portal/saved-links";
import { db } from "@/lib/db/client";
import { env } from "@/lib/env.server";

export const metadata: Metadata = { title: "Links & QR codes" };

/* /staff/events/:id/links (slice 5.5; design review 2026-12-12): this event's campaign links and QR codes. events.publish. */
export default async function EventLinksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await openEventTab(id, "links");
  const t = await getTranslations("Staff.links");
  const { data: row, error } = await db().from("events").select("slug, event_shifts (id)").eq("id", id).single();
  if (error) throw new Error(`links event: ${error.message}`);
  const event = { id, slug: row.slug, title: session.event.title, hasShifts: row.event_shifts.length > 0 };

  return (
    <EventWorkspace session={session} current="links">
      <p className="m-0 text-ink-soft">{t("eventLead")}</p>
      <LinkBuilder events={[event]} siteUrl={env().NEXT_PUBLIC_SITE_URL ?? "https://thesourceofhope.org"} />
      <SavedLinks eventId={id} />
    </EventWorkspace>
  );
}
