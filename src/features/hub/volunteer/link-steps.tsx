"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
import { formatEventDate, formatTime, formatTimeRange } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import type { VolunteerStep } from "@/lib/hub-url";
import type { LinkPerson, LinkView } from "@/lib/volunteer/link-flows";
import { saveDraft } from "../draft";
import { useHub } from "../hub-context";
import { HubActions, HubLoading, HubSheet, HubTitle } from "../hub-frame";
import { HubError } from "../hub-states";
import { SignNow } from "./sign-now";
import { useHubData } from "../use-hub-data";

type ActionResult = { ok: true; cascaded?: string[] } | { ok: false; error: string };

async function post(body: unknown): Promise<ActionResult> {
  const response = await fetch("/api/volunteer/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" }).catch(() => null);
  return ((await response?.json().catch(() => null)) as ActionResult | null) ?? { ok: false, error: "failed" };
}

const TONE = { incomplete: "warning", awaiting_agreement: "warning", confirmed: "success", checked_in: "success", cancelled: "neutral", removed_at_cutoff: "neutral", no_show: "neutral" } as const;

function EventHeader({ view }: { view: LinkView }) {
  const e = useTranslations("Events");
  const locale = useLocale() as AppLocale;
  const starts = new Date(view.event.startsAt);
  return (
    <p className="m-0 text-ink-soft">
      {view.event.title} · {e("at", { date: formatEventDate(starts, locale), time: formatTimeRange(starts, new Date(view.event.endsAt), locale) })}
    </p>
  );
}

function CancelButton({ label, title, confirm, onConfirm }: { label: string; title: string; confirm: string; onConfirm: () => Promise<void> }) {
  const t = useTranslations("Hub.volunteer.manage");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button type="button" variant="tertiary" size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={t("cancelText")}
        footer={
          <>
            <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
              {t("keep")}
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await onConfirm();
                setBusy(false);
                setOpen(false);
              }}
            >
              {confirm}
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </>
  );
}

function PersonRow({ person, view, onChanged }: { person: LinkPerson; view: LinkView; onChanged: (message: string | null) => void }) {
  const t = useTranslations("Hub.volunteer.manage");
  const locale = useLocale() as AppLocale;
  const [editing, setEditing] = useState(false);
  const [shiftIds, setShiftIds] = useState(person.shiftIds);
  const [error, setError] = useState<string | null>(null);
  const active = !["cancelled", "removed_at_cutoff", "no_show"].includes(person.status);
  const name = `${person.firstName} ${person.lastName}`;
  const shifts = view.shifts.filter((s) => person.shiftIds.includes(s.id)).map((s) => s.label);

  return (
    <li className="flex flex-col gap-2 rounded-md border border-line px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading level={3} size="xl">
          {name}
        </Heading>
        <Badge tone={TONE[person.status]}>{t(`statuses.${person.status}`)}</Badge>
      </div>
      {shifts.length ? <p className="m-0 text-sm text-ink-soft">{shifts.join(", ")}</p> : null}
      {active && !view.event.closed ? (
        editing ? (
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="mb-1 text-sm font-semibold text-ink">{t("shiftsFor", { name })}</legend>
            {view.shifts.map((s) => {
              const full = s.taken >= s.capacity && !person.shiftIds.includes(s.id);
              return (
                <Checkbox
                  key={s.id}
                  label={`${s.label} · ${formatTimeRange(new Date(s.startsAt), new Date(s.endsAt), locale)}${full ? ` · ${t("full")}` : ""}`}
                  checked={shiftIds.includes(s.id)}
                  disabled={full}
                  onCheckedChange={(checked) => setShiftIds((ids) => (checked ? [...ids, s.id] : ids.filter((id) => id !== s.id)))}
                />
              );
            })}
            {error ? <Alert tone="danger">{t(`errors.${error as "failed"}`)}</Alert> : null}
            <div className="flex gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                disabled={!shiftIds.length}
                onClick={async () => {
                  const result = await post({ action: "shifts", registrationId: person.registrationId, shiftIds });
                  if (!result.ok) return setError(result.error);
                  setEditing(false);
                  onChanged(t("saved"));
                }}
              >
                {t("saveShifts")}
              </Button>
              <Button type="button" variant="tertiary" size="sm" onClick={() => setEditing(false)}>
                {t("keep")}
              </Button>
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" aria-label={t("changeFor", { name })} onClick={() => setEditing(true)}>
              {t("change")}
            </Button>
            <CancelButton
              label={t("cancelPerson", { name: person.firstName })}
              title={t("cancelTitle", { name })}
              confirm={t("cancelConfirm", { name: person.firstName })}
              onConfirm={async () => {
                const result = await post({ action: "cancel", registrationIds: [person.registrationId] });
                onChanged(result.ok ? (result.cascaded?.length ? t("cascaded", { names: result.cascaded.join(", ") }) : t("cancelled", { name })) : t(`errors.${(result as { error: string }).error as "failed"}`));
              }}
            />
          </div>
        )
      ) : null}
    </li>
  );
}

function Manage({ view, reload }: { view: LinkView; reload: () => void }) {
  const t = useTranslations("Hub.volunteer.manage");
  const locale = useLocale() as AppLocale;
  const [message, setMessage] = useState<string | null>(null);
  const active = view.people.filter((p) => !["cancelled", "removed_at_cutoff", "no_show"].includes(p.status));
  const cutoff = new Date(view.event.cutoffAt);
  return (
    <HubSheet>
      <HubTitle>{t("title")}</HubTitle>
      <EventHeader view={view} />
      {view.event.closed ? <Alert tone="info">{t("closed")}</Alert> : <p className="m-0 text-ink-soft">{t("cutoff", { date: formatEventDate(cutoff, locale), time: formatTime(cutoff, locale) })}</p>}
      {view.canSign && !view.event.closed ? <SignNow /> : null}
      <div aria-live="polite">{message ? <Alert tone="info">{message}</Alert> : null}</div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {view.people.map((p) => (
          <PersonRow
            key={p.registrationId}
            person={p}
            view={view}
            onChanged={(m) => {
              setMessage(m);
              reload();
            }}
          />
        ))}
      </ul>
      {active.length > 1 && !view.event.closed ? (
        <div>
          <CancelButton
            label={t("cancelAll")}
            title={t("cancelAllTitle")}
            confirm={t("cancelAll")}
            onConfirm={async () => {
              const result = await post({ action: "cancel", registrationIds: active.map((p) => p.registrationId) });
              setMessage(result.ok ? t("allCancelled") : t("errors.failed"));
              reload();
            }}
          />
        </div>
      ) : null}
      {view.checkInQrSvg && active.length ? (
        <section aria-labelledby="checkin-code" className="flex flex-col items-start gap-2 rounded-md border border-line p-4">
          <Heading level={3} size="xl" id="checkin-code">
            {t("checkInTitle")}
          </Heading>
          <p className="m-0 text-sm text-ink-soft">{t("checkInText")}</p>
          {/* Markup from our own QR generator on the server, never from user input. */}
          <div role="img" aria-label={t("checkInAlt")} className="w-44" dangerouslySetInnerHTML={{ __html: view.checkInQrSvg }} />
        </section>
      ) : null}
      <p className="m-0 text-sm text-muted">
        {t("addPeople")} <TextLink href={`/events?action=volunteer&event=${view.event.slug}&step=shift`}>{t("signUpMore")}</TextLink>
      </p>
    </HubSheet>
  );
}

function Confirm({ view, purpose, reload }: { view: LinkView; purpose: "complete" | "guardian" | "finish"; reload: () => void }) {
  const t = useTranslations("Hub.volunteer.confirm");
  const hub = useHub();
  const locale = useLocale() as AppLocale;
  const person = view.people[0];
  const guardian = purpose === "guardian";
  const [values, setValues] = useState({ firstName: guardian ? "" : (person?.firstName ?? ""), lastName: guardian ? "" : (person?.lastName ?? ""), phone: "", adult: false, agree: false, photoConsent: false });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!person) return null;
  const minorName = `${person.firstName} ${person.lastName}`;
  const done = person.status !== "incomplete";
  const cutoff = new Date(view.event.cutoffAt);
  const missing = !values.firstName.trim() || !values.lastName.trim() || (guardian ? !values.agree : !values.adult);

  if (done) {
    return (
      <>
        <HubSheet>
          <HubTitle>{t("doneTitle")}</HubTitle>
          <EventHeader view={view} />
          {view.canSign && !view.event.closed ? <SignNow /> : <Alert tone="info">{t("doneText", { date: formatEventDate(cutoff, locale), time: formatTime(cutoff, locale) })}</Alert>}
        </HubSheet>
        <HubActions>
          <Button type="button" onClick={hub.close}>
            {t("close")}
          </Button>
        </HubActions>
      </>
    );
  }

  return (
    <>
      <HubSheet>
        <HubTitle intro={guardian ? t("guardianIntro", { name: minorName, registrant: view.registrantName }) : t("completeIntro", { registrant: view.registrantName })}>
          {guardian ? t("guardianTitle", { name: person.firstName }) : t("completeTitle")}
        </HubTitle>
        <EventHeader view={view} />
        <p className="m-0 text-sm text-ink-soft">{t("shifts", { shifts: view.shifts.filter((s) => person.shiftIds.includes(s.id)).map((s) => s.label).join(", ") })}</p>
        {view.event.closed ? <Alert tone="warning">{t("closed")}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={guardian ? t("yourFirstName") : t("firstName")} error={tried && !values.firstName.trim() ? t("required") : undefined}>
            <Input autoComplete="given-name" value={values.firstName} onChange={(ev) => setValues({ ...values, firstName: ev.currentTarget.value })} />
          </Field>
          <Field label={guardian ? t("yourLastName") : t("lastName")} error={tried && !values.lastName.trim() ? t("required") : undefined}>
            <Input autoComplete="family-name" value={values.lastName} onChange={(ev) => setValues({ ...values, lastName: ev.currentTarget.value })} />
          </Field>
        </div>
        <Field label={t("phone")} optional>
          <Input type="tel" autoComplete="tel" value={values.phone} onChange={(ev) => setValues({ ...values, phone: ev.currentTarget.value })} />
        </Field>
        {guardian ? (
          <Checkbox label={t("agree", { name: person.firstName })} error={tried && !values.agree ? t("agreeError") : undefined} checked={values.agree} onCheckedChange={(c) => setValues({ ...values, agree: c === true })} />
        ) : (
          <Checkbox label={t("adult")} error={tried && !values.adult ? t("adultError") : undefined} checked={values.adult} onCheckedChange={(c) => setValues({ ...values, adult: c === true })} />
        )}
        <Checkbox label={guardian ? t("photoMinor", { name: person.firstName }) : t("photo")} checked={values.photoConsent} onCheckedChange={(c) => setValues({ ...values, photoConsent: c === true })} />
        <p className="m-0 text-sm text-muted">{t("nextSign", { date: formatEventDate(cutoff, locale), time: formatTime(cutoff, locale) })}</p>
        {error ? <Alert tone="danger">{t(`errors.${error as "failed"}`)}</Alert> : null}
        {!guardian && !view.event.closed ? (
          <CancelButton
            label={t("cantMakeIt")}
            title={t("cancelTitle")}
            confirm={t("cancelConfirm")}
            onConfirm={async () => {
              await post({ action: "cancel", registrationIds: [person.registrationId] });
              reload();
            }}
          />
        ) : null}
      </HubSheet>
      <HubActions>
        <Button
          type="button"
          loading={busy}
          disabled={view.event.closed}
          onClick={async () => {
            setTried(true);
            if (missing) return;
            setBusy(true);
            const result = await post({ action: guardian ? "guardian" : "complete", firstName: values.firstName, lastName: values.lastName, phone: values.phone, adult: values.adult, photoConsent: values.photoConsent });
            setBusy(false);
            if (!result.ok) return setError(result.error);
            reload();
          }}
        >
          {t("submit")}
        </Button>
      </HubActions>
    </>
  );
}

/**
 * Finishing an Eventbrite RSVP (slice 6.5, 02 §5.6): the normal sign-up,
 * prefilled with the people Eventbrite gave us and a blank place for each
 * unnamed ticket. The registrant chooses shifts, fixes names, removes
 * anyone not coming, and the server finishes the imported party.
 */
function FinishRsvp({ view }: { view: LinkView }) {
  const t = useTranslations("Hub.volunteer.finish");
  const hub = useHub();
  const intake = view.intake!;
  const ready = !intake.finished && !view.event.closed;

  useEffect(() => {
    if (!ready) return;
    const blank = { phone: "", age: "adult", birthYear: "", signedForByRegistrant: false, guardianEmail: "", photoConsent: false, shiftIds: [] as string[] };
    const named = intake.people.map((p, i) => ({ ...blank, key: p.isRegistrant ? "me" : `rsvp-${i}`, firstName: p.firstName, lastName: p.lastName, email: p.email, isRegistrant: p.isRegistrant }));
    const unnamed = Array.from({ length: Math.max(0, intake.partySize - named.length) }, (_, i) => ({ ...blank, key: `guest-${i}`, firstName: "", lastName: "", email: "", isRegistrant: false }));
    const members = [...named, ...unnamed];
    saveDraft(`volunteer:${view.event.slug}`, {
      shiftIds: [],
      group: members.length > 1,
      members,
      result: null,
      intake: { registrationIds: Object.fromEntries(intake.people.map((p, i) => [p.isRegistrant ? "me" : `rsvp-${i}`, p.registrationId])) },
    });
    hub.replace({ action: "volunteer", event: view.event.slug, step: "shift" });
  }, [ready, intake, view.event.slug, hub]);

  if (ready)
    return (
      <HubSheet>
        <HubLoading />
      </HubSheet>
    );
  return (
    <>
      <HubSheet>
        <HubTitle>{intake.finished ? t("doneTitle") : t("closedTitle")}</HubTitle>
        <EventHeader view={view} />
        <p className="m-0 text-ink-soft">{intake.finished ? t("doneText") : t("closedText")}</p>
      </HubSheet>
      <HubActions>
        <Button type="button" onClick={hub.close}>
          {t("close")}
        </Button>
      </HubActions>
    </>
  );
}

/** The emailed-link steps (spec §9.6): manage, complete, guardian, finish. Data comes from the link session. */
export function LinkSteps({ step }: { step: VolunteerStep }) {
  const t = useTranslations("Hub.volunteer.link");
  const data = useHubData<{ ok: true; view: LinkView }>("/api/volunteer/link");
  // Keep the last view on screen while it reloads after a change, so messages and focus stay put.
  const [last, setLast] = useState<LinkView | null>(null);
  const fresh = data.status === "ready" && data.data.ok ? data.data.view : null;
  if (fresh && fresh !== last) setLast(fresh);
  const shown = fresh ?? (data.status === "loading" ? last : null);
  if (shown) {
    if ((step === "manage" || step === "sign") && (shown.purpose === "manage" || shown.purpose === "sign")) return <Manage view={shown} reload={data.retry} />;
    if (step === "finish" && shown.purpose === "finish" && shown.intake) return <FinishRsvp view={shown} />;
    if ((step === "complete" || step === "guardian" || step === "finish") && shown.purpose === step) return <Confirm view={shown} purpose={step} reload={data.retry} />;
  }
  if (data.status === "loading")
    return (
      <HubSheet>
        <HubLoading />
      </HubSheet>
    );
  if (data.status === "error" || data.status === "not-found" || !data.data.ok)
    return (
      <HubSheet>
        <HubTitle>{t("expiredTitle")}</HubTitle>
        <p className="m-0 text-ink-soft">{t("expired")}</p>
        {data.status === "error" ? <HubError onRetry={data.retry} /> : null}
      </HubSheet>
    );
  return (
    <HubSheet>
      <HubTitle>{t("expiredTitle")}</HubTitle>
      <p className="m-0 text-ink-soft">{t("expired")}</p>
    </HubSheet>
  );
}
