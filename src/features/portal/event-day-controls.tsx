"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownTrayIcon, CheckIcon, MagnifyingGlassIcon, PrinterIcon } from "@heroicons/react/24/outline";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { formatTime } from "@/i18n/format";
import { useRouter } from "@/i18n/navigation";
import { matchesSearch } from "@/lib/volunteer/roster-rules";
import { checkInVolunteer, closeOutEvent, exportRosterPdf, recordRosterPrint, exportSummaryCsv, undoVolunteerCheckIn, type EventDayActionError } from "./event-day-actions";

/*
 * Event-day controls (slice 6.7, spec §15): the event picker, print and
 * download buttons, check-in mode and closeout.
 */

function useErrorText() {
  const t = useTranslations("Staff.volunteers.day.errors");
  return (error: EventDayActionError) => t(error);
}

/** Pick the event; the page reloads with it. */
export function EventPicker({ events, eventId, path }: { events: { value: string; label: string }[]; eventId: string; path: string }) {
  const t = useTranslations("Staff.volunteers.day");
  const router = useRouter();
  return (
    <div className="max-w-md print:hidden">
      <Select label={t("event")} name="event" options={events} value={eventId} onValueChange={(v) => v && v !== eventId && router.replace(`${path}?event=${v}`)} />
    </div>
  );
}

/** Fetch a stored file: the download route checks the permission again and audits it. */
function download(id: string) {
  const link = document.createElement("a");
  link.href = `/staff/exports/${id}`;
  link.download = "";
  document.body.append(link);
  link.click();
  link.remove();
}

export function PrintControls({ eventId, shiftId }: { eventId: string; shiftId: string | null }) {
  const t = useTranslations("Staff.volunteers.day.print");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<EventDayActionError | null>(null);
  return (
    <div className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            // Audited first (roster prints are, 02 §7); a failed audit doesn't block the backup paper.
            await recordRosterPrint(eventId);
            window.print();
          }}
        >
          <PrinterIcon aria-hidden="true" />
          {t("printButton")}
        </Button>
        <Button
          type="button"
          loading={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const result = await exportRosterPdf(eventId, shiftId);
              if (!result.ok) return setError(result.error);
              download(result.value.id);
              router.refresh();
            })
          }
        >
          <ArrowDownTrayIcon aria-hidden="true" />
          {t("pdfButton")}
        </Button>
      </div>
      <div aria-live="polite">{error ? <Alert tone="danger">{errorText(error)}</Alert> : null}</div>
    </div>
  );
}

export type CheckInRow = { id: string; name: string; note: string | null; shifts: string; status: "confirmed" | "checked_in"; checkedInAt: string | null };

const UNDO_MS = 5000;

/**
 * Check-in mode (spec §15): a large search, counts at the top, one tap to
 * check in (44px targets, usable at 360px), and Undo for five seconds.
 * Changes show at once; the server's answer can still put them back.
 */
export function CheckInMode({ rows, closed }: { rows: CheckInRow[]; closed: boolean }) {
  const t = useTranslations("Staff.volunteers.day.checkIn");
  const errorText = useErrorText();
  const router = useRouter();
  const [query, setQuery] = useState("");
  // Local changes until the server's list catches up.
  const [local, setLocal] = useState<Record<string, { status: CheckInRow["status"]; at: string | null }>>({});
  const [recent, setRecent] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  // Other people check volunteers in too: refresh the list every 20 seconds.
  useEffect(() => {
    const every = window.setInterval(() => router.refresh(), 20_000);
    return () => window.clearInterval(every);
  }, [router]);
  useEffect(() => () => void (timer.current && window.clearTimeout(timer.current)), []);

  const shown = useMemo(() => rows.map((r) => ({ ...r, ...(local[r.id] ? { status: local[r.id].status, checkedInAt: local[r.id].at } : {}) })), [rows, local]);
  const checked = shown.filter((r) => r.status === "checked_in").length;
  const visible = shown.filter((r) => matchesSearch(r.name, query));

  const offerUndo = (row: { id: string; name: string } | null) => {
    if (timer.current) window.clearTimeout(timer.current);
    setRecent(row);
    if (row) timer.current = window.setTimeout(() => setRecent(null), UNDO_MS);
  };

  const checkIn = async (row: CheckInRow) => {
    setError(null);
    setLocal((s) => ({ ...s, [row.id]: { status: "checked_in", at: new Date().toISOString() } }));
    offerUndo({ id: row.id, name: row.name });
    const result = await checkInVolunteer(row.id);
    if (result.ok) return;
    // Already checked in by someone else: that's the state anyway.
    if (result.error === "already_checked_in") return;
    setLocal((s) => ({ ...s, [row.id]: { status: "confirmed", at: null } }));
    offerUndo(null);
    setError(errorText(result.error));
  };

  const undo = async (row: { id: string; name: string }) => {
    offerUndo(null);
    setError(null);
    setLocal((s) => ({ ...s, [row.id]: { status: "confirmed", at: null } }));
    const result = await undoVolunteerCheckIn(row.id);
    if (result.ok) return toast.success(t("undone", { name: row.name }));
    setLocal((s) => ({ ...s, [row.id]: { status: "checked_in", at: s[row.id]?.at ?? null } }));
    setError(errorText(result.error));
  };

  return (
    <div className="flex flex-col gap-4 pb-24">
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-3 border-b border-line bg-surface px-4 py-3 md:-mx-8 md:px-8">
        <p className="m-0 text-xl font-bold text-ink" aria-live="polite">
          {t("counts", { checked, expected: shown.length })}
        </p>
        <Field label={t("search")}>
          <Input type="search" inputMode="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
        </Field>
      </div>
      {closed ? <Alert tone="info">{t("closed")}</Alert> : null}
      <div aria-live="assertive">{error ? <Alert tone="danger">{error}</Alert> : null}</div>
      {!shown.length ? <p className="m-0 text-ink-soft">{t("empty")}</p> : null}
      {shown.length && !visible.length ? (
        <p className="m-0 flex items-center gap-2 text-ink-soft">
          <MagnifyingGlassIcon aria-hidden="true" className="size-5" />
          {t("noMatch", { query })}
        </p>
      ) : null}
      <ul aria-label={t("list")} className="m-0 flex list-none flex-col p-0">
        {visible.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3 border-b border-line-soft py-3">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="font-semibold text-ink">{row.name}</span>
              <span className="text-sm text-ink-soft">{[row.shifts, row.note].filter(Boolean).join(" · ")}</span>
            </span>
            {row.status === "checked_in" ? (
              <Badge tone="success" className="inline-flex shrink-0 items-center gap-1">
                <CheckIcon aria-hidden="true" className="size-4" />
                {row.checkedInAt ? t("checkedIn", { time: formatTime(new Date(row.checkedInAt), "en-US") }) : t("checkedIn", { time: "" })}
              </Badge>
            ) : closed ? null : (
              <Button type="button" className="shrink-0" aria-label={t("buttonFor", { name: row.name })} onClick={() => void checkIn(row)}>
                {t("button")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {recent ? (
        <div role="status" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface-inverse text-on-inverse pb-safe">
          <div className="mx-auto flex max-w-page items-center justify-between gap-3 px-4 pt-3">
            <span>{t("done", { name: recent.name })}</span>
            <Button type="button" variant="secondary" surface="inverse" aria-label={t("undoFor", { name: recent.name })} onClick={() => void undo(recent)}>
              {t("undo")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Close out, after a confirmation that names the event and the no-shows it will mark. */
export function CloseoutButton({ eventId, eventTitle, notYet }: { eventId: string; eventTitle: string; notYet: number }) {
  const t = useTranslations("Staff.volunteers.day.closeout");
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<EventDayActionError | null>(null);
  return (
    <>
      <div>
        <Button type="button" variant="danger" onClick={() => (setError(null), setOpen(true))}>
          {t("button", { event: eventTitle })}
        </Button>
      </div>
      <Dialog
        open={open}
        onOpenChange={(next) => !next && setOpen(false)}
        title={t("dialogTitle", { event: eventTitle })}
        description={t("dialogText", { count: notYet })}
        footer={
          <>
            <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
              {t("keep")}
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const result = await closeOutEvent(eventId);
                  if (!result.ok) return setError(result.error);
                  toast.success(t("done", { event: eventTitle }));
                  setOpen(false);
                })
              }
            >
              {t("button", { event: eventTitle })}
            </Button>
          </>
        }
      >
        {error ? <Alert tone="danger">{errorText(error)}</Alert> : <span />}
      </Dialog>
    </>
  );
}

export function SummaryButton({ eventId }: { eventId: string }) {
  const t = useTranslations("Staff.volunteers.day.closeout");
  const errorText = useErrorText();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<EventDayActionError | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button
          type="button"
          variant="secondary"
          loading={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const result = await exportSummaryCsv(eventId);
              if (!result.ok) return setError(result.error);
              download(result.value.id);
              router.refresh();
            })
          }
        >
          <ArrowDownTrayIcon aria-hidden="true" />
          {t("summaryButton")}
        </Button>
      </div>
      <div aria-live="polite">{error ? <Alert tone="danger">{errorText(error)}</Alert> : null}</div>
    </div>
  );
}
