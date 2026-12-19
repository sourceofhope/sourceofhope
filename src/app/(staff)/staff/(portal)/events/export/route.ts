import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { hasPermission, PermissionError } from "@/lib/permissions";
import { MAX_SELECTED } from "@/lib/events/workspace-rules";
import { attendeesCsv, eventsReportCsv } from "@/lib/reports/event-exports";

/*
 * GET /staff/events/export?kind=attendees|report&id=…&id=… (design review
 * 2026-12-12): the Events list's group actions. Attendee lists need
 * rosters.export (contact details only with volunteers.contact too); the
 * report needs reports.view. Every download is audited.
 */

const NO_STORE = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f-]{36}$/;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const ids = [...new Set(url.searchParams.getAll("id"))];
  if ((kind !== "attendees" && kind !== "report") || !ids.length || ids.length > MAX_SELECTED || !ids.every((id) => UUID.test(id))) {
    return NextResponse.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  }
  let staff;
  try {
    ({ staff } = await requirePermission(kind === "attendees" ? "rosters.export" : "reports.view"));
  } catch (error) {
    if (error instanceof PermissionError) return NextResponse.json({ error: error.denial.reason }, { status: error.denial.status, headers: NO_STORE });
    throw error;
  }
  const now = new Date();
  const withContact = kind === "attendees" && hasPermission(staff, "volunteers.contact");
  const file = kind === "attendees" ? await attendeesCsv(ids, withContact, now) : await eventsReportCsv(ids, now);
  await audit({
    actorStaffId: staff.id,
    action: kind === "attendees" ? "roster.export" : "report.export",
    targetType: "events",
    targetId: null,
    after: { kind, events: ids, ...(kind === "attendees" ? { contact: withContact } : {}) },
  });
  return new NextResponse(file.body, {
    headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.fileName}"` },
  });
}
