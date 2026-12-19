import { NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { requirePermission } from "@/lib/auth/guard";
import { parsePeriod } from "@/lib/giving/ops";
import { PermissionError } from "@/lib/permissions";
import { REPORTS, reportCsv, type ReportKey } from "@/lib/reports/report-files";

/*
 * GET /staff/toolbox/giving/export?report=designation|campaign&period=…
 * (slice 7.4; design review 2026-12-12): the giving report's CSVs, for
 * giving.view. Every export is audited. Nothing is stored: the file is
 * built for this download only.
 */

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const report = REPORTS.find((r) => r !== "events" && r === url.searchParams.get("report")) as ReportKey | undefined;
  const period = parsePeriod(url.searchParams.get("period") ?? undefined);
  let staff;
  try {
    ({ staff } = await requirePermission("giving.view"));
  } catch (error) {
    if (error instanceof PermissionError) return NextResponse.json({ error: error.denial.reason }, { status: error.denial.status, headers: NO_STORE });
    throw error;
  }
  if (!report) return NextResponse.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  const file = await reportCsv(report, period, new Date());
  await audit({ actorStaffId: staff.id, action: "report.export", targetType: "report", targetId: null, after: { report, period } });
  return new NextResponse(file.body, {
    headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.fileName}"` },
  });
}
