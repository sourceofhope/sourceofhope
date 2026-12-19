"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/field";
import { TextLink } from "@/components/ui/link";
import { Table, TableHead, Td, Th } from "@/components/ui/table";
import { MAX_SELECTED } from "@/lib/events/workspace-rules";

export type EventsTableRow = {
  id: string;
  title: string;
  /** The first tab this person can open, or null for report-only staff. */
  href: string | null;
  when: string;
  status: "draft" | "published" | "cancelled" | "archived";
  platforms: string;
};

export type GroupAction = "attendees" | "report";

const STATUS_TONE = {
  draft: "neutral",
  published: "success",
  cancelled: "danger",
  archived: "neutral",
} as const;

/**
 * The Events list with group actions (design review 2026-12-12): tick
 * several events, then download each one's attendee list or their outcomes
 * report in one file. The buttons are plain download links to
 * /staff/events/export, which checks the toggles again and audits.
 */
export function EventsTable({
  rows,
  actions,
}: {
  rows: EventsTableRow[];
  actions: GroupAction[];
}) {
  const t = useTranslations("Staff.events");
  const [selected, setSelected] = useState<string[]>([]);
  const selectable = actions.length > 0;
  const toggle = (id: string, on: boolean) =>
    setSelected((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)));
  const all = rows.length > 0 && selected.length === rows.length;
  const href = (kind: GroupAction) =>
    `/staff/events/export?${new URLSearchParams([["kind", kind], ...selected.map((id) => ["id", id])]).toString()}`;
  const tooMany = selected.length > MAX_SELECTED;

  return (
    <div className="flex flex-col gap-4">
      {selectable ? (
        <div
          className="flex flex-wrap items-center gap-3"
          role="group"
          aria-label={t("group.label")}
        >
          <p className="m-0 text-ink-soft" aria-live="polite">
            {tooMany
              ? t("group.tooMany", { max: MAX_SELECTED })
              : t("group.selected", { count: selected.length })}
          </p>
          {actions.map((kind) =>
            selected.length && !tooMany ? (
              <a
                key={kind}
                href={href(kind)}
                download
                className={buttonStyles({ variant: "secondary", size: "sm" })}
              >
                {t(`group.${kind}`)}
              </a>
            ) : (
              <Button
                type="button"
                key={kind}
                variant="secondary"
                size="sm"
                disabled
              >
                {t(`group.${kind}`)}
              </Button>
            ),
          )}
          {selected.length ? (
            <Button
              type="button"
              variant="tertiary"
              size="sm"
              onClick={() => setSelected([])}
            >
              {t("group.clear")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <Table caption={t("caption")} hideCaption>
        <TableHead>
          <tr>
            {selectable ? (
              <Th>
                <Checkbox
                  label={<span className="sr-only">{t("group.all")}</span>}
                  checked={all}
                  onCheckedChange={(on) =>
                    setSelected(on ? rows.map((r) => r.id) : [])
                  }
                />
              </Th>
            ) : null}
            <Th>{t("columns.event")}</Th>
            <Th>{t("columns.when")}</Th>
            <Th>{t("columns.status")}</Th>
            <Th>{t("columns.platforms")}</Th>
          </tr>
        </TableHead>
        <tbody>
          {rows.map((event) => (
            <tr key={event.id}>
              {selectable ? (
                <Td>
                  <Checkbox
                    label={
                      <span className="sr-only">
                        {t("group.select", { event: event.title })}
                      </span>
                    }
                    checked={selected.includes(event.id)}
                    onCheckedChange={(on) => toggle(event.id, Boolean(on))}
                  />
                </Td>
              ) : null}
              <Td>
                {event.href ? (
                  <TextLink href={event.href}>{event.title}</TextLink>
                ) : (
                  event.title
                )}
              </Td>
              <Td>{event.when}</Td>
              <Td>
                <Badge tone={STATUS_TONE[event.status]}>
                  {t(`status.${event.status}`)}
                </Badge>
              </Td>
              <Td>{event.platforms}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
