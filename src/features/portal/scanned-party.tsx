"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TextLink } from "@/components/ui/link";
import type { PartyCheckInResult, ScannedParty } from "@/lib/volunteer/party-checkin";
import { checkInScannedParty, lookUpParty } from "./scan-actions";

const STATUS_TONE = { confirmed: "info", checked_in: "success" } as const;

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
/** The code from the URL's fragment: null when there's none, undefined while rendering on the server. */
const readCode = () => new URLSearchParams(window.location.hash.slice(1)).get("c");

/**
 * The party a scanned code is for (design review 2026-12-12): who's in it,
 * who's ready, and one button to check in everyone ready. People still
 * missing an agreement or a finished sign-up are named, not checked in.
 */
export function ScannedPartyView() {
  const t = useTranslations("Staff.scan");
  const ts = useTranslations("Staff.volunteers");
  const code = useSyncExternalStore(subscribe, readCode, () => undefined);
  const [party, setParty] = useState<ScannedParty | null>(null);
  const [lookupError, setError] = useState<"denied" | "unknown" | "failed" | null>(null);
  const [done, setDone] = useState<PartyCheckInResult | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!code) return;
    void lookUpParty(code).then((result) => {
      setDone(null);
      if (result.ok) {
        setError(null);
        setParty(result.value);
      } else setError(result.error);
    });
  }, [code]);

  const error = code === null ? "missing" : lookupError;
  if (error) {
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="warning">{t(`errors.${error}`)}</Alert>
        <p className="m-0">
          <TextLink href="/staff/toolbox/scanner">{t("scanAnother")}</TextLink>
        </p>
      </div>
    );
  }
  if (!party || !code) return <p className="m-0 text-ink-soft">{t("loading")}</p>;

  const ready = party.people.filter((p) => p.status === "confirmed");
  const starts = new Date(party.event.startsAt);
  const today = starts.toDateString() === new Date().toDateString();

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <p className="m-0 text-lg font-semibold text-ink">{party.event.title}</p>
        <p className="m-0 text-ink-soft">{starts.toLocaleString("en-US", { dateStyle: "full", timeStyle: "short", timeZone: "America/Chicago" })}</p>
      </div>
      {!today ? <Alert tone="warning">{t("notToday")}</Alert> : null}
      {party.event.closed ? <Alert tone="info">{t("closed")}</Alert> : null}

      <ul className="m-0 flex list-none flex-col divide-y divide-line rounded-lg border border-line p-0">
        {party.people.map((person) => (
          <li key={person.registrationId} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold text-ink">{person.name}</span>
              <span className="text-sm text-ink-soft">{[person.shifts, person.isMinor ? ts("minor") : null].filter(Boolean).join(" · ")}</span>
            </span>
            <Badge tone={person.status in STATUS_TONE ? STATUS_TONE[person.status as keyof typeof STATUS_TONE] : "warning"}>{ts(`status.${person.status}`)}</Badge>
          </li>
        ))}
      </ul>

      {done ? (
        <Alert tone={done.notReady.length ? "warning" : "success"} title={t("doneTitle", { count: done.checkedIn.length })}>
          {done.notReady.length ? t("notReady", { names: done.notReady.join(", ") }) : null}
        </Alert>
      ) : (
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            size="lg"
            loading={pending}
            disabled={!ready.length || party.event.closed}
            onClick={() =>
              start(async () => {
                const result = await checkInScannedParty(code);
                if (!result.ok) {
                  setError(result.error);
                  return;
                }
                setDone(result.value);
                const refreshed = await lookUpParty(code);
                if (refreshed.ok) setParty(refreshed.value);
              })
            }
          >
            {t("checkInReady", { count: ready.length })}
          </Button>
          {party.people.length > ready.length ? <p className="m-0 text-sm text-ink-soft">{t("someNotReady")}</p> : null}
        </div>
      )}

      <div className="flex flex-wrap gap-6">
        <TextLink href="/staff/toolbox/scanner">{t("scanAnother")}</TextLink>
        <TextLink href={`/staff/events/${party.event.id}/check-in`}>{t("openCheckIn")}</TextLink>
      </div>
    </div>
  );
}
