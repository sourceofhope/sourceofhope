import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/db/client";
import { env } from "@/lib/env.server";
import { runJob } from "@/lib/jobs/run";
import { runEventbriteCapacity, runEventbriteIntake } from "@/lib/volunteer/intake";
import { runCutoff, runReminders } from "@/lib/volunteer/jobs";

/*
 * GET /api/jobs/:job — scheduled jobs (02 §11), called by Vercel Cron with
 * `Authorization: Bearer <CRON_SECRET>`. Each run is recorded in job_runs.
 * Later phases add retention and reconcile-payments here.
 */

const JOBS: Record<string, () => Promise<Record<string, unknown>>> = {
  cutoff: () => runCutoff(),
  reminders: () => runReminders(),
  "eventbrite-intake": () => runEventbriteIntake(),
  "eventbrite-capacity": () => runEventbriteCapacity(),
};

function authorized(request: Request): boolean {
  const secret = env().CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function GET(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await params;
  const run = JOBS[job];
  if (!run) return NextResponse.json({ error: "unknown_job" }, { status: 404 });
  if (!isDatabaseConfigured()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const result = await runJob(job, run);
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
