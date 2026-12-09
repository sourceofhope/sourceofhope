import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { hasPermission, PermissionError } from "@/lib/permissions";
import { readExport } from "@/lib/volunteer/exports";

/*
 * GET /staff/exports/:id — download a roster export (slice 6.7). The only
 * way a stored file leaves the bucket: rosters.export is checked again, and
 * a file with contact details also needs volunteers.contact. Expired files
 * (30 days) are gone. Every download is audited.
 */

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: RouteContext<"/staff/exports/[id]">) {
  const { id } = await params;
  let staff;
  try {
    ({ staff } = await requirePermission("rosters.export"));
  } catch (error) {
    if (error instanceof PermissionError) return NextResponse.json({ error: error.denial.reason }, { status: error.denial.status, headers: NO_STORE });
    throw error;
  }
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  const found = await readExport(id);
  if (!found) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
  if (found.file.fields.includes("contact") && !hasPermission(staff, "volunteers.contact")) {
    return NextResponse.json({ error: "missing_permission" }, { status: 403, headers: NO_STORE });
  }

  await audit({ actorStaffId: staff.id, action: "roster.export.download", targetType: "roster_export", targetId: id, after: { kind: found.file.kind, fields: found.file.fields, eventId: found.file.eventId } });
  return new NextResponse(found.body, {
    headers: {
      ...NO_STORE,
      "Content-Type": found.contentType,
      "Content-Disposition": `attachment; filename="${found.file.fileName}"`,
    },
  });
}
