import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db/client";
import type { RosterPdfFonts } from "@/lib/pdf/roster-pdf";

/*
 * Roster exports (slice 6.7, 02 §8.3): generated files live in the private
 * roster-exports bucket for 30 days, then the daily job deletes them. Files
 * are only ever served through /staff/exports/:id, which checks the
 * permission again; there are no signed or public URLs. Every export and
 * every download is audited with the fields it holds.
 */

export const EXPORT_BUCKET = "roster-exports";

export type ExportKind = "roster_pdf" | "summary_csv";

/** The optional fields a file can hold; each needs its own toggle to read. */
export type ExportField = "contact";

const CONTENT_TYPE: Record<ExportKind, string> = { roster_pdf: "application/pdf", summary_csv: "text/csv; charset=utf-8" };

export type RosterExport = { id: string; eventId: string; kind: ExportKind; fields: ExportField[]; fileName: string; byteSize: number; createdAt: string; expiresAt: string };

type Row = { id: string; event_id: string; kind: string; fields: string[]; file_name: string; byte_size: number; created_at: string; expires_at: string; storage_path: string };

const toExport = (r: Row): RosterExport => ({ id: r.id, eventId: r.event_id, kind: r.kind as ExportKind, fields: r.fields as ExportField[], fileName: r.file_name, byteSize: r.byte_size, createdAt: r.created_at, expiresAt: r.expires_at });

let fonts: Promise<RosterPdfFonts> | null = null;

/** The PDF fonts, read once per server instance (next.config traces them into the staff routes). */
export function pdfFonts(): Promise<RosterPdfFonts> {
  fonts ??= Promise.all([
    readFile(join(process.cwd(), "src/lib/pdf/fonts/NotoSans-Regular.ttf")),
    readFile(join(process.cwd(), "src/lib/pdf/fonts/NotoSans-Bold.ttf")),
  ]).then(([regular, bold]) => ({ regular, bold }));
  return fonts;
}

/** A file name without anything a header or file system would trip on. */
export function exportFileName(title: string, date: string, kind: ExportKind): string {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60);
  return `${base || "event"}-${date}-${kind === "roster_pdf" ? "roster.pdf" : "summary.csv"}`;
}

/** Store a generated file, record it and audit it. Returns the export, ready to download. */
export async function saveExport(input: { staffId: string; eventId: string; kind: ExportKind; fields: ExportField[]; fileName: string; body: Uint8Array | string }): Promise<RosterExport> {
  const bytes = typeof input.body === "string" ? new TextEncoder().encode(input.body) : input.body;
  const path = `${input.eventId}/${randomUUID()}${input.kind === "roster_pdf" ? ".pdf" : ".csv"}`;
  const { error: uploadError } = await db().storage.from(EXPORT_BUCKET).upload(path, bytes, { contentType: CONTENT_TYPE[input.kind], upsert: false });
  if (uploadError) throw new Error(`export upload: ${uploadError.message}`);
  const { data, error } = await db()
    .from("roster_exports")
    .insert({ event_id: input.eventId, kind: input.kind, fields: input.fields, storage_path: path, file_name: input.fileName, byte_size: bytes.byteLength, created_by: input.staffId })
    .select("id, event_id, kind, fields, file_name, byte_size, created_at, expires_at, storage_path")
    .single();
  if (error || !data) {
    await db().storage.from(EXPORT_BUCKET).remove([path]);
    throw new Error(`export record: ${error?.message}`);
  }
  await audit({ actorStaffId: input.staffId, action: "roster.export", targetType: "event", targetId: input.eventId, after: { exportId: data.id, kind: input.kind, fields: input.fields } });
  return toExport(data);
}

/** An event's exports that haven't expired, newest first. */
export async function listExports(eventId: string, now = new Date()): Promise<RosterExport[]> {
  const { data, error } = await db()
    .from("roster_exports")
    .select("id, event_id, kind, fields, file_name, byte_size, created_at, expires_at, storage_path")
    .eq("event_id", eventId)
    .gt("expires_at", now.toISOString())
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`exports: ${error.message}`);
  return (data ?? []).map(toExport);
}

/** One export and its bytes, or null when it doesn't exist or has expired. */
export async function readExport(id: string, now = new Date()): Promise<{ file: RosterExport; body: Blob; contentType: string } | null> {
  const { data, error } = await db().from("roster_exports").select("id, event_id, kind, fields, file_name, byte_size, created_at, expires_at, storage_path").eq("id", id).maybeSingle();
  if (error) throw new Error(`export: ${error.message}`);
  if (!data || new Date(data.expires_at) <= now) return null;
  const { data: body, error: downloadError } = await db().storage.from(EXPORT_BUCKET).download(data.storage_path);
  if (downloadError || !body) return null;
  const file = toExport(data);
  return { file, body, contentType: CONTENT_TYPE[file.kind] };
}

/** The daily job: delete expired files and their records (02 §8.3, 30 days). */
export async function purgeExpiredExports(now = new Date()): Promise<{ deleted: number }> {
  const { data, error } = await db().from("roster_exports").select("id, storage_path").lte("expires_at", now.toISOString()).limit(500);
  if (error) throw new Error(`expired exports: ${error.message}`);
  if (!data?.length) return { deleted: 0 };
  const { error: removeError } = await db()
    .storage.from(EXPORT_BUCKET)
    .remove(data.map((r) => r.storage_path));
  if (removeError) throw new Error(`export files: ${removeError.message}`);
  const { error: deleteError } = await db()
    .from("roster_exports")
    .delete()
    .in(
      "id",
      data.map((r) => r.id),
    );
  if (deleteError) throw new Error(`export records: ${deleteError.message}`);
  return { deleted: data.length };
}
