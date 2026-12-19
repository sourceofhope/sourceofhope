import "server-only";
import { revalidateTag } from "next/cache";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { db } from "@/lib/db/client";
import { EVENTS_TAG } from "@/lib/db/events";
import { intervalToHours } from "@/lib/db/public-events";
import type { Json } from "@/lib/db/types";
import { eventFormSchema, type EventForm, type Platform } from "./editor-schema";
import { utcToZoned, zonedToUtc } from "./time";

/*
 * The event editor's storage (slice 5.3). One record, entered once, feeds
 * every platform. Saving keeps shifts that already have sign-ups, writes
 * the audit log and refreshes the public site when the event is live.
 */

export type PublicationStatus = "not_published" | "publishing" | "published" | "failed" | "manual_needed" | "needs_update";

export type EditorEvent = {
  id: string;
  status: "draft" | "published" | "cancelled" | "archived";
  form: EventForm;
  /** Shift ids that have sign-ups, so they can't be removed. */
  lockedShifts: string[];
  publications: Partial<Record<Platform, { status: PublicationStatus; externalUrl: string | null; lastError: string | null; lastPublishedAt: string | null }>>;
};

export class EditorError extends Error {
  constructor(readonly code: "slugTaken" | "shiftHasSignups" | "notFound" | "invalid") {
    super(code);
    this.name = "EditorError";
  }
}

export async function listEditorEvents() {
  const { data, error } = await db()
    .from("events")
    .select("id, slug, status, starts_at, ownership, event_texts (locale, title), event_publications (platform, status)")
    .order("starts_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`events list: ${error.message}`);
  return (data ?? []).map((e) => ({
    id: e.id,
    slug: e.slug,
    status: e.status as EditorEvent["status"],
    startsAt: e.starts_at,
    ownership: e.ownership as "tsoh" | "partner",
    title: e.event_texts.find((t) => t.locale === "en")?.title ?? e.slug,
    publications: Object.fromEntries(e.event_publications.map((p) => [p.platform, p.status])) as Partial<Record<Platform, PublicationStatus>>,
  }));
}

export async function loadEditorEvent(id: string): Promise<EditorEvent | null> {
  const { data: e, error } = await db()
    .from("events")
    .select(
      "id, slug, status, ownership, partner_name, partner_signup_url, program_key, starts_at, ends_at, timezone, venue_name, address, hero_image_asset, open_to_public, need_categories, languages, min_age, accompany_under_age, required_agreements, cutoff_offset, event_texts (*), event_shifts (id, label, starts_at, ends_at, capacity), event_questions (id, position, label, help, kind, options, required), event_publications (platform, status, external_url, last_error, last_published_at)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`event load: ${error.message}`);
  if (!e) return null;
  const en = e.event_texts.find((t) => t.locale === "en");
  const start = utcToZoned(e.starts_at, e.timezone);
  const end = utcToZoned(e.ends_at, e.timezone);
  const image = (e.hero_image_asset ?? {}) as { asset?: string; alt?: string; consentCleared?: boolean };
  const shiftIds = e.event_shifts.map((s) => s.id);
  const { data: taken } = shiftIds.length ? await db().from("registration_shifts").select("shift_id").in("shift_id", shiftIds) : { data: [] };

  return {
    id: e.id,
    status: e.status as EditorEvent["status"],
    lockedShifts: [...new Set((taken ?? []).map((r) => r.shift_id))],
    publications: Object.fromEntries(
      e.event_publications.map((p) => [p.platform, { status: p.status as PublicationStatus, externalUrl: p.external_url, lastError: p.last_error, lastPublishedAt: p.last_published_at }]),
    ),
    form: {
      title: en?.title ?? "",
      slug: e.slug,
      programKey: (e.program_key ?? "") as EventForm["programKey"],
      ownership: e.ownership as EventForm["ownership"],
      partnerName: e.partner_name ?? "",
      partnerSignupUrl: e.partner_signup_url ?? "",
      date: start.date,
      startTime: start.time,
      endTime: end.time,
      venueName: e.venue_name ?? "",
      address: e.address ?? "",
      summary: en?.summary ?? "",
      description: en?.description ?? "",
      openToPublic: e.open_to_public,
      needCategories: e.need_categories as EventForm["needCategories"],
      languages: e.languages as EventForm["languages"],
      guestWho: en?.guest_who ?? "",
      guestBring: en?.guest_bring ?? "",
      guestCost: en?.guest_cost ?? "",
      accessibility: en?.accessibility ?? "",
      shifts: [...e.event_shifts]
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .map((s) => ({ id: s.id, label: s.label, startTime: utcToZoned(s.starts_at, e.timezone).time, endTime: utcToZoned(s.ends_at, e.timezone).time, capacity: s.capacity })),
      minAge: e.min_age,
      accompanyUnderAge: e.accompany_under_age,
      requiredAgreements: e.required_agreements as EventForm["requiredAgreements"],
      questions: [...e.event_questions]
        .sort((a, b) => a.position - b.position)
        .map((q) => ({ id: q.id, label: q.label, help: q.help ?? "", kind: q.kind as EventForm["questions"][number]["kind"], options: q.options, required: q.required })),
      volunteerExpect: en?.volunteer_expect ?? "",
      volunteerWear: en?.volunteer_wear ?? "",
      cutoffHours: Math.round(intervalToHours(e.cutoff_offset)),
      imageAsset: image.asset ?? "",
      imageAlt: image.alt ?? "",
      imageConsent: image.consentCleared === true,
    },
  };
}

/** Create or update an event. Returns its id. */
export async function saveEvent(input: EventForm, id: string | null): Promise<string> {
  const { staff } = await requirePermission("events.manage");
  const parsed = eventFormSchema.safeParse(input);
  if (!parsed.success) throw new EditorError("invalid");
  const f = parsed.data;
  const before = id ? await loadEditorEvent(id) : null;
  if (id && !before) throw new EditorError("notFound");

  const row = {
    slug: f.slug,
    ownership: f.ownership,
    partner_name: f.ownership === "partner" ? f.partnerName : null,
    partner_signup_url: f.ownership === "partner" ? f.partnerSignupUrl : null,
    program_key: f.programKey || null,
    starts_at: zonedToUtc(f.date, f.startTime),
    ends_at: zonedToUtc(f.date, f.endTime),
    venue_name: f.venueName || null,
    address: f.address || null,
    hero_image_asset: f.imageAsset ? ({ asset: f.imageAsset, alt: f.imageAlt, consentCleared: f.imageConsent } as Json) : null,
    open_to_public: f.openToPublic,
    need_categories: f.needCategories,
    languages: f.languages.length ? f.languages : ["en"],
    min_age: f.minAge,
    accompany_under_age: f.accompanyUnderAge,
    required_agreements: f.requiredAgreements,
    cutoff_offset: `${f.cutoffHours} hours`,
  };

  let eventId = id;
  if (id) {
    const { error } = await db().from("events").update(row).eq("id", id);
    if (error) throw error.code === "23505" ? new EditorError("slugTaken") : new Error(`event update: ${error.message}`);
  } else {
    const { data, error } = await db().from("events").insert({ ...row, created_by: staff.id }).select("id").single();
    if (error) throw error.code === "23505" ? new EditorError("slugTaken") : new Error(`event insert: ${error.message}`);
    eventId = data.id;
  }

  const { error: textError } = await db()
    .from("event_texts")
    .upsert(
      {
        event_id: eventId!,
        locale: "en",
        title: f.title,
        summary: f.summary || null,
        description: f.description || null,
        guest_who: f.guestWho || null,
        guest_bring: f.guestBring || null,
        guest_cost: f.guestCost || null,
        accessibility: f.accessibility || null,
        volunteer_expect: f.volunteerExpect || null,
        volunteer_wear: f.volunteerWear || null,
      },
      { onConflict: "event_id,locale" },
    );
  if (textError) throw new Error(`event texts: ${textError.message}`);

  // Shifts: update kept ones, add new ones, remove the rest unless people signed up for them.
  const keep = new Set(f.shifts.map((s) => s.id).filter(Boolean));
  const removed = (before?.form.shifts ?? []).filter((s) => s.id && !keep.has(s.id)).map((s) => s.id!);
  if (removed.some((shiftId) => before!.lockedShifts.includes(shiftId))) throw new EditorError("shiftHasSignups");
  if (removed.length) {
    const { error } = await db().from("event_shifts").delete().in("id", removed);
    if (error) throw new Error(`shift delete: ${error.message}`);
  }
  for (const shift of f.shifts) {
    const values = { label: shift.label, starts_at: zonedToUtc(f.date, shift.startTime), ends_at: zonedToUtc(f.date, shift.endTime), capacity: shift.capacity };
    const { error } = shift.id && before?.form.shifts.some((s) => s.id === shift.id)
      ? await db().from("event_shifts").update(values).eq("id", shift.id).eq("event_id", eventId!)
      : await db().from("event_shifts").insert({ ...values, event_id: eventId! });
    if (error) throw new Error(`shift save: ${error.message}`);
  }

  // Sign-up questions: in the order given; removing one removes its answers.
  const keepQuestions = new Set(f.questions.map((q) => q.id).filter(Boolean));
  const removedQuestions = (before?.form.questions ?? []).filter((q) => q.id && !keepQuestions.has(q.id)).map((q) => q.id!);
  if (removedQuestions.length) {
    const { error } = await db().from("event_questions").delete().in("id", removedQuestions);
    if (error) throw new Error(`question delete: ${error.message}`);
  }
  for (const [position, q] of f.questions.entries()) {
    const values = { position, label: q.label, help: q.help || null, kind: q.kind, options: q.kind === "choice" ? q.options : [], required: q.required };
    const { error } = q.id && before?.form.questions.some((x) => x.id === q.id)
      ? await db().from("event_questions").update(values).eq("id", q.id).eq("event_id", eventId!)
      : await db().from("event_questions").insert({ ...values, event_id: eventId! });
    if (error) throw new Error(`question save: ${error.message}`);
  }

  // Platforms that already have this event now show "Needs update" (spec §15 status chips).
  if (before) {
    const stale = (["eventbrite", "facebook_packet"] as const).filter((p) => before.publications[p]?.status === "published");
    if (stale.length) await db().from("event_publications").update({ status: "needs_update" }).eq("event_id", eventId!).in("platform", stale);
  }

  await audit({
    actorStaffId: staff.id,
    action: id ? "event.update" : "event.create",
    targetType: "event",
    targetId: eventId,
    before: before ? (before.form as unknown as Json) : null,
    after: f as unknown as Json,
  });
  if (before?.status === "published") revalidateTag(EVENTS_TAG, { expire: 0 });
  return eventId!;
}
