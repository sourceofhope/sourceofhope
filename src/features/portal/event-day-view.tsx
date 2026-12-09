import { getTranslations } from "next-intl/server";
import { DocumentArrowDownIcon } from "@heroicons/react/24/outline";
import { Heading } from "@/components/ui/heading";
import { linkStyles } from "@/components/ui/link";
import { formatEventDate, formatTime } from "@/i18n/format";
import type { RosterExport } from "@/lib/volunteer/exports";
import type { RosterEventOption } from "@/lib/volunteer/roster";
import { eventDayDefault } from "@/lib/volunteer/roster-rules";

/*
 * Shared pieces of the event-day pages (slice 6.7): which event to show,
 * the picker's options, and the list of stored files.
 */

/** The event from the URL when it's one of ours, else the one happening today (or the latest). */
export function pickEvent(events: readonly RosterEventOption[], requested: string | undefined, now: Date): string | null {
  return events.some((e) => e.id === requested) ? requested! : eventDayDefault(events, now);
}

export async function eventOptions(events: readonly RosterEventOption[], now: Date) {
  const t = await getTranslations("Staff.volunteers");
  return events.map((e) => ({ value: e.id, label: t("filters.eventOption", { title: e.title, date: formatEventDate(new Date(e.startsAt), "en-US", now) }) }));
}

/**
 * Stored files for an event, newest first, each a download through
 * /staff/exports/:id. Files holding contact details are listed only for
 * people who may read them.
 */
export async function ExportsList({ files, canContact, now }: { files: RosterExport[]; canContact: boolean; now: Date }) {
  const t = await getTranslations("Staff.volunteers.day.exports");
  const shown = files.filter((f) => canContact || !f.fields.includes("contact"));
  const when = (iso: string) => `${formatEventDate(new Date(iso), "en-US", now)} ${formatTime(new Date(iso), "en-US")}`;
  return (
    <section aria-labelledby="exports-title" className="flex flex-col gap-3 print:hidden">
      <Heading level={2} size="xl" id="exports-title">
        {t("title")}
      </Heading>
      <p className="m-0 text-sm text-ink-soft">{t("lead")}</p>
      {shown.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map((f) => (
            <li key={f.id} className="flex items-center gap-2">
              <DocumentArrowDownIcon aria-hidden="true" className="size-5 shrink-0 text-action" />
              <a href={`/staff/exports/${f.id}`} download className={linkStyles()}>
                {f.fileName}
              </a>
              <span className="text-sm text-ink-soft">
                {t("row", { kind: t(f.kind), date: when(f.createdAt), expires: formatEventDate(new Date(f.expiresAt), "en-US", now) })}
                {f.fields.includes("contact") ? ` · ${t("withContact")}` : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-ink-soft">{t("empty")}</p>
      )}
    </section>
  );
}
