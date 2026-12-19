"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, IconButton, buttonStyles } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Heading } from "@/components/ui/heading";
import { TextLink } from "@/components/ui/link";
import { Select } from "@/components/ui/select";
import { formatEventDate, formatTime, formatTimeRange } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import { currentAttribution } from "@/lib/attribution";
import type { HubEvent } from "@/lib/hub-data";
import type { HubState, VolunteerStep } from "@/lib/hub-url";
import { checkAnswers, NO, YES } from "@/lib/events/questions";
import { PARTY_MAX, validateParty, type PartyIssue, type PartyMember } from "@/lib/volunteer/party";
import type { SignupIssue, SignupResult } from "@/lib/volunteer/signup-schema";
import { useHubDraft } from "../draft";
import { useHub } from "../hub-context";
import { HubSheet, HubStep, HubTitle, HubActions } from "../hub-frame";
import { SignNow } from "./sign-now";

type MemberDraft = {
  key: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  age: "adult" | "minor";
  birthYear: string;
  isRegistrant: boolean;
  signedForByRegistrant: boolean;
  guardianEmail: string;
  photoConsent: boolean;
  shiftIds: string[];
};

/** Set when finishing an Eventbrite RSVP (slice 6.5): which form entry is which imported person. */
type IntakeDraft = { registrationIds: Record<string, string> };

/** `group` is from drafts saved before 2026-12-09; everyone listed now comes. */
type Draft = { shiftIds: string[]; group?: boolean; members: MemberDraft[]; result: Extract<SignupResult, { ok: true }> | null; intake?: IntakeDraft | null; answers?: Record<string, string> };

const blankMember = (key: string, isRegistrant: boolean, shiftIds: string[]): MemberDraft => ({
  key,
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  age: "adult",
  birthYear: "",
  isRegistrant,
  signedForByRegistrant: false,
  guardianEmail: "",
  photoConsent: false,
  shiftIds,
});

function toParty(members: MemberDraft[]): PartyMember[] {
  return members.map((m) => ({
    key: m.key,
    firstName: m.firstName,
    lastName: m.lastName,
    email: m.email || null,
    birthYear: m.age === "minor" ? Number(m.birthYear) || null : null,
    shiftIds: m.shiftIds,
    isRegistrant: m.isRegistrant,
    signedForByRegistrant: m.signedForByRegistrant,
    guardianEmail: m.guardianEmail || null,
  }));
}

/** Fields a person still has to fill in before the rules can be checked. */
function missingFields(m: MemberDraft): string[] {
  const missing: string[] = [];
  if (!m.firstName.trim()) missing.push("firstName");
  if (!m.lastName.trim()) missing.push("lastName");
  if (m.isRegistrant && !m.email.trim()) missing.push("email");
  if (m.isRegistrant && m.phone.replace(/\D/g, "").length < 10) missing.push("phone");
  if (m.age === "minor" && !/^\d{4}$/.test(m.birthYear)) missing.push("birthYear");
  return missing;
}

/** A shift the party wants more places on than it has left (the server says shift_full at the end otherwise). */
type SpotsIssue = { code: "not_enough_spots"; shiftId: string; spots: number };

function spotsIssues(members: MemberDraft[], shifts: HubEvent["shifts"]): SpotsIssue[] {
  return shifts.flatMap((shift) => {
    const wanted = members.filter((m) => m.shiftIds.includes(shift.id)).length;
    return wanted > shift.spotsLeft ? [{ code: "not_enough_spots" as const, shiftId: shift.id, spots: Math.max(shift.spotsLeft, 0) }] : [];
  });
}

function useIssueText() {
  const t = useTranslations("Hub.volunteer.issues");
  return (issue: PartyIssue | SignupIssue | SpotsIssue, members: MemberDraft[], shifts: HubEvent["shifts"]) => {
    const key = "key" in issue ? issue.key : "keys" in issue ? (issue as { keys: string[] }).keys[1] : undefined;
    const member = members.find((m) => m.key === key);
    const name = member ? (member.isRegistrant ? t("you") : `${member.firstName} ${member.lastName}`.trim()) : "";
    const shift = "shiftId" in issue && issue.shiftId ? shifts.find((s) => s.id === issue.shiftId)?.label : undefined;
    const values = { name, minAge: "minAge" in issue ? (issue.minAge ?? 0) : 0, underAge: "underAge" in issue ? (issue.underAge ?? 0) : 0, max: PARTY_MAX, shift: shift ?? "", spots: "spots" in issue ? issue.spots : 0 };
    return t.has(issue.code as "needs_shift") ? t(issue.code as "needs_shift", values) : t("generic");
  };
}

/**
 * Volunteer (spec §9.6): shift → people → review → done. The browser checks
 * the same party rules the server enforces, so problems show as people type;
 * the server's answer is still the one that counts.
 */
export function SignupFlow({ event, step }: { event: HubEvent; step: VolunteerStep }) {
  const t = useTranslations("Hub.volunteer");
  const e = useTranslations("Events");
  const hub = useHub();
  const locale = useLocale() as AppLocale;
  const issueText = useIssueText();
  const { draft, update, clear } = useHubDraft<Draft>(`volunteer:${event.slug}`, { shiftIds: [], members: [], result: null, intake: null });
  const [submitting, setSubmitting] = useState(false);
  const [serverIssues, setServerIssues] = useState<SignupIssue[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [triedNext, setTriedNext] = useState(false);
  const labels = [t("steps.shift"), t("steps.people"), t("steps.review")];
  const base: HubState = { action: "volunteer", event: event.slug };
  const open = event.shifts.filter((s) => s.spotsLeft > 0);

  const members = useMemo(() => (draft.members.length ? draft.members : [blankMember("me", true, draft.shiftIds)]), [draft.members, draft.shiftIds]);
  const partyEvent = { startsAt: new Date(event.startsAt), timezone: event.timezone, minAge: event.minAge, accompanyUnderAge: event.accompanyUnderAge };
  const fieldsMissing = members.some((m) => missingFields(m).length > 0);
  const issues = [...(fieldsMissing ? [] : validateParty(toParty(members), partyEvent)), ...spotsIssues(members, event.shifts)];
  // Each step is checked before the next opens (design review 2026-12-09): a
  // shift that has filled since it was chosen sends them back to choose again.
  const fullChosen = event.shifts.filter((s) => draft.shiftIds.includes(s.id) && s.spotsLeft <= 0);
  const shiftReady = draft.shiftIds.length > 0 && fullChosen.length === 0;
  // The event's sign-up questions, answered once for the group (design review 2026-12-12).
  const answers = draft.answers ?? {};
  const answerIssues = checkAnswers(event.questions, answers).issues;
  const peopleReady = !fieldsMissing && issues.length === 0 && answerIssues.length === 0;

  // Normalization (spec §9.3): a later step without what it needs opens the first incomplete one.
  const wanted = step === "event" ? "shift" : step;
  const normalized: VolunteerStep =
    wanted === "done" && !draft.result ? "review" : wanted !== "shift" && wanted !== "done" && !shiftReady ? "shift" : wanted === "review" && !peopleReady ? "people" : wanted;
  useEffect(() => {
    if (normalized !== step && ["shift", "people", "review", "done"].includes(normalized)) hub.replace({ ...base, step: normalized });
    // `base` is rebuilt each render from the slug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalized, step, hub, event.slug]);

  // Errors show once someone tries to continue from this step, not from the one before.
  const [triedOn, setTriedOn] = useState(normalized);
  if (triedOn !== normalized) {
    setTriedOn(normalized);
    setTriedNext(false);
  }

  const setMember = (key: string, patch: Partial<MemberDraft>) => update({ members: members.map((m) => (m.key === key ? { ...m, ...patch } : m)) });

  if (event.signupClosed) {
    return (
      <HubStep label={t("door")} parent={{ action: "volunteer" }}>
        <HubTitle>{event.title}</HubTitle>
        <Alert tone="warning">{t("closedNote")}</Alert>
      </HubStep>
    );
  }

  if (normalized === "done" && draft.result) {
    const r = draft.result;
    const cutoff = new Date(r.cutoffAt);
    const starts = new Date(event.startsAt);
    return (
      <>
        <HubSheet>
          <HubTitle intro={`${event.title} · ${e("at", { date: formatEventDate(starts, locale), time: formatTimeRange(starts, new Date(event.endsAt), locale) })}`}>{t("done.title")}</HubTitle>
          {r.signsFor.length && r.canSignNow ? <SignNow names={r.signsFor.join(", ")} /> : null}
          {r.signsFor.length && !r.canSignNow ? (
            <Alert tone="info" title={t("done.signTitle")}>
              <p className="m-0">{t("done.sign", { names: r.signsFor.join(", "), date: formatEventDate(cutoff, locale), time: formatTime(cutoff, locale) })}</p>
            </Alert>
          ) : null}
          {r.emailed.length ? <p className="m-0 text-ink">{t("done.emailed", { names: r.emailed.join(", ") })}</p> : null}
          {r.confirmed.length ? <p className="m-0 text-ink">{t("done.confirmed", { names: r.confirmed.join(", ") })}</p> : null}
          {event.venueName || event.address ? <p className="m-0 text-ink-soft">{t("done.where", { place: [event.venueName, event.address].filter(Boolean).join(", ") })}</p> : null}
          {event.volunteer.wear ? <p className="m-0 text-ink-soft">{t("done.wear", { wear: event.volunteer.wear })}</p> : null}
          <p className="m-0 text-ink">{t("done.manage")}</p>
          <div>
            <a href={`/api/hub/event/${event.slug}/ics`} download={`${event.slug}.ics`} className={buttonStyles({ variant: "secondary", size: "sm" })}>
              {t("done.calendar")}
            </a>
          </div>
        </HubSheet>
        <HubActions>
          <Button
            type="button"
            onClick={() => {
              clear();
              hub.close();
            }}
          >
            {t("done.close")}
          </Button>
        </HubActions>
      </>
    );
  }

  if (normalized === "shift") {
    return (
      <HubStep
        label={t("door")}
        steps={labels}
        current={1}
        parent={{ action: "volunteer" }}
        actions={
          <Button
            type="button"
            onClick={() => {
              setTriedNext(true);
              if (shiftReady) hub.push({ ...base, step: "people" });
            }}
          >
            {t("continue")}
          </Button>
        }
      >
        <HubTitle intro={`${event.title} · ${formatEventDate(new Date(event.startsAt), locale)}`}>{t("shiftTitle")}</HubTitle>
        {draft.intake ? <Alert tone="info">{t("finish.note", { count: members.length })}</Alert> : null}
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 font-semibold text-ink">{t("shiftLabel")}</legend>
          {event.shifts.map((shift) => {
            const full = shift.spotsLeft <= 0;
            const checked = draft.shiftIds.includes(shift.id);
            return (
              <div key={shift.id} className="flex items-start justify-between gap-3 rounded-md border border-line px-4 py-2">
                <Checkbox
                  label={`${shift.label} · ${formatTimeRange(new Date(shift.startsAt), new Date(shift.endsAt), locale)}`}
                  checked={checked}
                  // A chosen shift that has since filled stays tickable, so it can be unticked.
                  disabled={full && !checked}
                  onCheckedChange={(checked) => {
                    const shiftIds = checked ? [...draft.shiftIds, shift.id] : draft.shiftIds.filter((id) => id !== shift.id);
                    update({ shiftIds, members: draft.members.map((m) => ({ ...m, shiftIds: m.shiftIds.filter((id) => shiftIds.includes(id)).length ? m.shiftIds.filter((id) => shiftIds.includes(id)) : shiftIds })) });
                  }}
                />
                <span className="shrink-0 pt-3 text-sm">{full ? <Badge tone="neutral">{t("full")}</Badge> : t("spotsLeft", { count: shift.spotsLeft })}</span>
              </div>
            );
          })}
        </fieldset>
        {!open.length ? (
          <Alert tone="info">
            <p className="m-0">
              {t("allFull")} <TextLink href="/events">{t("otherEvents")}</TextLink>
            </p>
          </Alert>
        ) : null}
        {fullChosen.length ? <Alert tone="danger">{fullChosen.map((shift) => t("issues.shift_full", { shift: shift.label })).join(" ")}</Alert> : null}
        {triedNext && !draft.shiftIds.length ? <Alert tone="danger">{t("chooseShift")}</Alert> : null}
      </HubStep>
    );
  }

  const chosen = event.shifts.filter((s) => draft.shiftIds.includes(s.id));
  const visibleIssues = serverIssues ?? (triedNext ? issues : issues.filter((i) => i.code !== "party_too_small"));

  if (normalized === "people") {
    const person = (m: MemberDraft, index: number) => {
      const id = (field: string) => `vol-${m.key}-${field}`;
      const problems = triedNext ? missingFields(m) : [];
      const label = m.isRegistrant ? t("people.you") : t("people.person", { n: index });
      return (
        <fieldset key={m.key} className="m-0 flex animate-tab-in flex-col gap-3 rounded-md border border-line p-4 motion-reduce:animate-none">
          <legend className="sr-only">{label}</legend>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p aria-hidden="true" className="m-0 font-semibold text-ink">
              {label}
            </p>
            {!m.isRegistrant ? <IconButton label={t("people.remove", { name: m.firstName || label })} icon={<TrashIcon aria-hidden="true" />} onClick={() => update({ members: members.filter((x) => x.key !== m.key) })} /> : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("people.firstName")} error={problems.includes("firstName") ? t("people.required") : undefined}>
              <Input id={id("first")} autoComplete={m.isRegistrant ? "given-name" : "off"} value={m.firstName} onChange={(ev) => setMember(m.key, { firstName: ev.currentTarget.value })} />
            </Field>
            <Field label={t("people.lastName")} error={problems.includes("lastName") ? t("people.required") : undefined}>
              <Input id={id("last")} autoComplete={m.isRegistrant ? "family-name" : "off"} value={m.lastName} onChange={(ev) => setMember(m.key, { lastName: ev.currentTarget.value })} />
            </Field>
          </div>
          <Select
            label={t("people.age")}
            options={[
              { value: "adult", label: t("people.adult") },
              { value: "minor", label: t("people.minor") },
            ]}
            value={m.age}
            onValueChange={(age) => age && setMember(m.key, { age })}
          />
          {m.age === "minor" ? (
            <Field label={t("people.birthYear")} description={t("people.birthYearHint")} error={problems.includes("birthYear") ? t("people.birthYearError") : undefined}>
              <Input id={id("year")} inputMode="numeric" maxLength={4} value={m.birthYear} onChange={(ev) => setMember(m.key, { birthYear: ev.currentTarget.value.replace(/\D/g, "") })} />
            </Field>
          ) : null}
          {m.age === "adult" || m.isRegistrant ? (
            <Field label={t("people.email")} optional={!m.isRegistrant && m.age === "minor"} description={m.isRegistrant ? undefined : t("people.emailHint")} error={problems.includes("email") ? t("people.required") : undefined}>
              <Input id={id("email")} type="email" autoComplete={m.isRegistrant ? "email" : "off"} value={m.email} onChange={(ev) => setMember(m.key, { email: ev.currentTarget.value })} />
            </Field>
          ) : null}
          {m.isRegistrant ? (
            <Field label={t("people.phone")} error={problems.includes("phone") ? t("people.phoneError") : undefined}>
              <Input id={id("phone")} type="tel" autoComplete="tel" value={m.phone} onChange={(ev) => setMember(m.key, { phone: ev.currentTarget.value })} />
            </Field>
          ) : null}
          {m.age === "minor" && !m.isRegistrant ? (
            <Checkbox label={t("people.guardianOfThem", { name: m.firstName || t("people.thisPerson") })} checked={m.signedForByRegistrant} onCheckedChange={(checked) => setMember(m.key, { signedForByRegistrant: checked === true })} />
          ) : null}
          {m.age === "minor" && (m.isRegistrant || !m.signedForByRegistrant) ? (
            <Field label={t("people.guardianEmail")} description={t(m.isRegistrant ? "people.guardianEmailYou" : "people.guardianEmailHint")}>
              <Input id={id("guardian")} type="email" autoComplete="off" value={m.guardianEmail} onChange={(ev) => setMember(m.key, { guardianEmail: ev.currentTarget.value })} />
            </Field>
          ) : null}
          {chosen.length > 1 ? (
            <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
              <legend className="mb-1 text-sm font-semibold text-ink">{t("people.shifts")}</legend>
              {chosen.map((shift) => (
                <Checkbox
                  key={shift.id}
                  label={shift.label}
                  checked={m.shiftIds.includes(shift.id)}
                  onCheckedChange={(checked) => setMember(m.key, { shiftIds: checked ? [...m.shiftIds, shift.id] : m.shiftIds.filter((id) => id !== shift.id) })}
                />
              ))}
            </fieldset>
          ) : null}
          <Checkbox label={t("people.photo")} description={m.age === "minor" ? t("people.photoMinor") : undefined} checked={m.photoConsent} onCheckedChange={(checked) => setMember(m.key, { photoConsent: checked === true })} />
        </fieldset>
      );
    };

    return (
      <HubStep
        label={t("door")}
        steps={labels}
        current={2}
        parent={{ ...base, step: "shift" }}
        actions={
          <Button
            type="button"
            onClick={() => {
              setTriedNext(true);
              setServerIssues(null);
              if (peopleReady) {
                if (!draft.members.length) update({ members });
                hub.push({ ...base, step: "review" });
              }
            }}
          >
            {t("continue")}
          </Button>
        }
      >
        <HubTitle>{t("people.title")}</HubTitle>
        {members.map((m, i) => person(m, i))}
        {event.questions.length ? (
          <fieldset className="m-0 flex flex-col gap-4 rounded-md border border-line p-4">
            <legend className="px-1 font-semibold text-ink">{t("questions.title")}</legend>
            <p className="m-0 text-sm text-ink-soft">{t("questions.lead")}</p>
            {event.questions.map((q) => {
              const problem = triedNext ? answerIssues.find((i) => i.questionId === q.id) : undefined;
              const error = problem ? t(`questions.${problem.code === "answer_required" ? "required" : q.kind === "number" ? "number" : "invalid"}`) : undefined;
              const value = answers[q.id] ?? "";
              const setAnswer = (next: string) => update({ answers: { ...answers, [q.id]: next } });
              if (q.kind === "choice" || q.kind === "yes_no") {
                const options = q.kind === "yes_no" ? [YES, NO].map((v) => ({ value: v, label: v === YES ? t("questions.yes") : t("questions.no") })) : q.options.map((o) => ({ value: o, label: o }));
                return <Select key={q.id} label={q.label} description={q.help ?? undefined} optional={!q.required} error={error} name={`answer-${q.id}`} options={options} value={value || null} placeholder={t("questions.choose")} onValueChange={(v) => setAnswer(v ?? "")} />;
              }
              return (
                <Field key={q.id} label={q.label} description={q.help ?? undefined} optional={!q.required} error={error}>
                  {q.kind === "long_text" ? (
                    <Textarea rows={3} maxLength={1000} value={value} onChange={(e) => setAnswer(e.currentTarget.value)} />
                  ) : (
                    <Input type={q.kind === "number" ? "number" : "text"} inputMode={q.kind === "number" ? "decimal" : undefined} maxLength={q.kind === "number" ? 20 : 200} value={value} onChange={(e) => setAnswer(e.currentTarget.value)} />
                  )}
                </Field>
              );
            })}
          </fieldset>
        ) : null}
        {members.length < PARTY_MAX ? (
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={() => update({ members: [...members, blankMember(`p${Date.now().toString(36)}`, false, draft.shiftIds)] })}>
              <PlusIcon aria-hidden="true" />
              {t("people.add")}
            </Button>
          </div>
        ) : (
          <Alert tone="info">
            <p className="m-0">
              {t("people.bigGroup")} <TextLink href="/contact">{t("people.contactUs")}</TextLink>
            </p>
          </Alert>
        )}
        {visibleIssues.length ? (
          <Alert tone="danger" title={t("issuesTitle")}>
            <ul className="m-0 pl-5">
              {visibleIssues.map((issue, i) => (
                <li key={i}>{issueText(issue, members, event.shifts)}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </HubStep>
    );
  }

  // Review.
  const registrantAdult = members.find((m) => m.isRegistrant)?.age === "adult";
  const signsFor = members.filter((m) => (m.isRegistrant && registrantAdult) || (registrantAdult && m.age === "minor" && m.signedForByRegistrant)).map((m) => (m.isRegistrant ? t("issues.you") : m.firstName));
  const emailed = members.filter((m) => !((m.isRegistrant && registrantAdult) || (registrantAdult && m.age === "minor" && m.signedForByRegistrant))).map((m) => (m.age === "minor" ? t("review.guardianOf", { name: m.firstName }) : m.firstName));

  return (
    <HubStep
      label={t("door")}
      steps={labels}
      current={3}
      parent={{ ...base, step: "people" }}
      actions={
        <Button
          type="button"
          loading={submitting}
          onClick={async () => {
            setSubmitting(true);
            setFailure(null);
            // An Eventbrite RSVP finishes its imported party; anyone else signs up anew.
            const response = await fetch(draft.intake ? "/api/volunteer/finish" : "/api/volunteer/signup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                event: event.slug,
                members: members.map((m) => ({ ...m, email: m.email.trim(), guardianEmail: m.guardianEmail.trim(), birthYear: m.age === "minor" ? Number(m.birthYear) : null })),
                answers: checkAnswers(event.questions, answers).clean,
                attribution: currentAttribution(),
                locale: locale.startsWith("es") ? "es" : "en",
                website: "",
                ...(draft.intake ? { registrationIds: Object.fromEntries(Object.entries(draft.intake.registrationIds).filter(([key]) => members.some((m) => m.key === key))) } : {}),
              }),
            }).catch(() => null);
            setSubmitting(false);
            const result = (await response?.json().catch(() => null)) as SignupResult | null;
            if (result?.ok) {
              update({ result });
              await hub.complete({ ...base, step: "done" });
              return;
            }
            if (result && !result.ok && result.issues?.length) {
              setServerIssues(result.issues);
              hub.back({ ...base, step: "people" });
              return;
            }
            setFailure(result && !result.ok ? result.error : "failed");
          }}
        >
          {t("review.submit")}
        </Button>
      }
    >
      <HubTitle intro={`${event.title} · ${formatEventDate(new Date(event.startsAt), locale)}`}>{t("review.title")}</HubTitle>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {members.map((m) => (
          <li key={m.key} className="rounded-md border border-line px-4 py-3">
            <Heading level={3} size="xl">
              {[m.firstName, m.lastName].join(" ")}
            </Heading>
            <p className="m-0 text-sm text-ink-soft">
              {[m.age === "minor" ? t("people.minor") : t("people.adult"), event.shifts.filter((s) => m.shiftIds.includes(s.id)).map((s) => s.label).join(", "), m.photoConsent ? t("review.photoYes") : t("review.photoNo")].join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      {event.questions.some((q) => answers[q.id]?.trim()) ? (
        <dl className="m-0 flex flex-col gap-2 rounded-md border border-line px-4 py-3">
          {event.questions
            .filter((q) => answers[q.id]?.trim())
            .map((q) => (
              <div key={q.id}>
                <dt className="text-sm text-ink-soft">{q.label}</dt>
                <dd className="m-0 font-semibold text-ink">{answers[q.id] === YES ? t("questions.yes") : answers[q.id] === NO ? t("questions.no") : answers[q.id]}</dd>
              </div>
            ))}
        </dl>
      ) : null}
      <Alert tone="info">
        <p className="m-0">
          {signsFor.length ? t("review.signsFor", { names: signsFor.join(", ") }) : null} {emailed.length ? t("review.emailed", { names: emailed.join(", ") }) : null}
        </p>
      </Alert>
      {failure ? <Alert tone="danger">{t(`errors.${failure as "failed"}`)}</Alert> : null}
    </HubStep>
  );
}
