"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Disclosure } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Checkbox, ErrorSummary, Field, Input, useZodForm } from "@/components/ui/field";
import { RadioCards } from "@/components/ui/radio-cards";
import { Select } from "@/components/ui/select";
import { formatMoney } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import { currentAttribution } from "@/lib/attribution";
import { DESIGNATIONS, donorSchema, feeCents, GIFT_DEFAULT, GIFT_MAX_DOLLARS, GIFT_MIN_DOLLARS, GIFT_PRESETS, mealsFor, parseDollars, type Designation, type GiftRequest } from "@/lib/giving/gift";
import { firstIncompleteStep, GIVE_STEPS, type HubState } from "@/lib/hub-url";
import { useHubDraft } from "../draft";
import { useHub } from "../hub-context";
import { HubStep, HubTitle } from "../hub-frame";
import type { GiveData } from "./give-data";
import { GiftPayment } from "./gift-payment";

type GiftKind = "once" | "monthly";
type GiveState = Extract<HubState, { action: "give" }>;

export type GiftDraft = {
  preset: string;
  custom: string;
  coverFee: boolean;
  designation: Designation;
  tributeType: "" | "honor" | "memory";
  tributeName: string;
  firstName: string;
  lastName: string;
  email: string;
};

export function giftDraftKey(kind: GiftKind) {
  return `give:${kind}`;
}

function amountCentsOf(draft: GiftDraft): number | null {
  if (draft.preset === "other") return parseDollars(draft.custom);
  const preset = Number(draft.preset);
  return Number.isFinite(preset) && preset > 0 ? preset * 100 : null;
}

function amountProblem(draft: GiftDraft): "amountMissing" | "amountMin" | "amountMax" | "tributeName" | null {
  const cents = amountCentsOf(draft);
  if (cents === null) return "amountMissing";
  if (cents < GIFT_MIN_DOLLARS * 100) return "amountMin";
  if (cents > GIFT_MAX_DOLLARS * 100) return "amountMax";
  if (draft.tributeType && !draft.tributeName.trim()) return "tributeName";
  return null;
}

/** The request the server prices; built from the draft, never from a displayed total. */
export function giftRequest(kind: GiftKind, draft: GiftDraft, locale: string): GiftRequest {
  return {
    kind,
    amountCents: amountCentsOf(draft) ?? 0,
    coverFee: draft.coverFee,
    designation: draft.designation,
    tribute: draft.tributeType && draft.tributeName.trim() ? { type: draft.tributeType, name: draft.tributeName.trim() } : null,
    donor: { firstName: draft.firstName.trim(), lastName: draft.lastName.trim(), email: draft.email.trim() },
    attribution: currentAttribution(),
    locale: locale.startsWith("es") ? "es" : "en",
  };
}

function AmountStep({ kind, state, data, draft, update, labels }: StepProps) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const locale = useLocale() as AppLocale;
  const [tried, setTried] = useState(false);
  const problem = amountProblem(draft);
  const cents = amountCentsOf(draft);
  const meals = cents ? mealsFor(cents / 100, data.mealsPerDollar) : null;
  const designations = DESIGNATIONS.map((value) => ({ value, label: value === "general" ? t("amount.general") : (data.programs.find((p) => p.key === value)?.name ?? value) }));

  return (
    <HubStep
      label={t(`types.${kind}.label`)}
      steps={labels}
      current={1}
      parent={{ action: "give", type: kind, designation: state.designation }}
      actions={
        <Button
          type="button"
          onClick={() => {
            setTried(true);
            if (!problem) hub.push({ ...state, step: "details" });
          }}
        >
          {t("continue")}
        </Button>
      }
    >
      <HubTitle>{t(`amount.title.${kind}`)}</HubTitle>
      <RadioCards
        label={t("amount.label")}
        layout="grid"
        options={[...GIFT_PRESETS[kind].map((dollars) => ({ value: String(dollars), label: formatMoney(dollars, locale) })), { value: "other", label: t("amount.other") }]}
        value={draft.preset}
        onValueChange={(preset) => update({ preset })}
        error={tried && problem === "amountMissing" && draft.preset !== "other" ? t("errors.amountMissing") : undefined}
      />
      {draft.preset === "other" ? (
        <Field
          label={t("amount.custom")}
          description={t("amount.customHint", { min: formatMoney(GIFT_MIN_DOLLARS, locale) })}
          error={tried && problem && problem !== "tributeName" ? t(`errors.${problem}`, { min: formatMoney(GIFT_MIN_DOLLARS, locale), max: formatMoney(GIFT_MAX_DOLLARS, locale) }) : undefined}
        >
          <Input inputMode="decimal" autoComplete="off" value={draft.custom} onChange={(event) => update({ custom: event.currentTarget.value })} />
        </Field>
      ) : null}
      <p aria-live="polite" className="m-0 min-h-6 font-semibold text-ink">
        {meals ? t(`amount.meals.${kind}`, { count: meals }) : null}
      </p>
      <Select label={t("amount.designation")} options={designations} value={draft.designation} onValueChange={(value) => value && update({ designation: value })} />
      <Disclosure label={t("amount.tribute")} defaultOpen={Boolean(draft.tributeType)}>
        <div className="flex flex-col gap-4 pt-2">
          <RadioCards
            label={t("amount.tributeType")}
            layout="grid"
            options={[
              { value: "honor", label: t("amount.honor") },
              { value: "memory", label: t("amount.memory") },
            ]}
            value={draft.tributeType || null}
            onValueChange={(tributeType) => update({ tributeType })}
          />
          <Field label={t("amount.tributeName")} optional={!draft.tributeType} error={tried && problem === "tributeName" ? t("errors.tributeName") : undefined}>
            <Input autoComplete="off" maxLength={100} value={draft.tributeName} onChange={(event) => update({ tributeName: event.currentTarget.value })} />
          </Field>
          <p className="m-0 text-sm text-muted">{t("amount.tributeNote")}</p>
        </div>
      </Disclosure>
      <Checkbox
        label={t("amount.coverFee", { fee: formatMoney((cents && cents >= GIFT_MIN_DOLLARS * 100 ? feeCents(cents) : 0) / 100, locale, { cents: true }) })}
        checked={draft.coverFee}
        onCheckedChange={(checked) => update({ coverFee: checked === true })}
      />
    </HubStep>
  );
}

function DetailsStep({ kind, state, draft, update, labels }: StepProps) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const form = useZodForm(donorSchema, { defaultValues: { firstName: draft.firstName, lastName: draft.lastName, email: draft.email } });
  const errors = form.formState.errors;
  const message = (key?: string) => (key ? t(`errors.${key}` as "errors.required") : undefined);
  const summary = (["firstName", "lastName", "email"] as const)
    .filter((name) => errors[name]?.message)
    .map((name) => ({ fieldId: `give-${name}`, message: `${t(`details.${name}`)}: ${message(errors[name]?.message)}` }));

  return (
    <HubStep
      label={t(`types.${kind}.label`)}
      steps={labels}
      current={2}
      parent={{ ...state, step: "amount" }}
      actions={
        <Button type="submit" form="give-details">
          {t("continue")}
        </Button>
      }
    >
      <HubTitle intro={t("details.intro")}>{t("details.title")}</HubTitle>
      {form.formState.submitCount > 0 && summary.length ? <ErrorSummary errors={summary} /> : null}
      <form
        id="give-details"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => {
          update(values);
          hub.push({ ...state, step: "payment" });
        })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("details.firstName")} error={message(errors.firstName?.message)}>
            <Input id="give-firstName" autoComplete="given-name" {...form.register("firstName")} />
          </Field>
          <Field label={t("details.lastName")} error={message(errors.lastName?.message)}>
            <Input id="give-lastName" autoComplete="family-name" {...form.register("lastName")} />
          </Field>
        </div>
        <Field label={t("details.email")} description={t("details.emailHint")} error={message(errors.email?.message)}>
          <Input id="give-email" type="email" autoComplete="email" {...form.register("email")} />
        </Field>
      </form>
    </HubStep>
  );
}

type StepProps = {
  kind: GiftKind;
  state: GiveState;
  data: GiveData;
  draft: GiftDraft;
  update: (patch: Partial<GiftDraft>) => void;
  labels: string[];
};

/** Give one-time or monthly (spec §9.7): amount → details → payment → done. */
export function GiftFlow({ kind, state, data }: { kind: GiftKind; state: GiveState; data: GiveData }) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const initialDesignation = state.designation && (DESIGNATIONS as readonly string[]).includes(state.designation) ? (state.designation as Designation) : "general";
  const { draft, update } = useHubDraft<GiftDraft>(giftDraftKey(kind), {
    preset: String(GIFT_DEFAULT[kind]),
    custom: "",
    coverFee: false,
    designation: initialDesignation,
    tributeType: "",
    tributeName: "",
    firstName: "",
    lastName: "",
    email: "",
  });
  const labels = useMemo(() => [t("steps.amount"), t("steps.details"), t("steps.payment")], [t]);

  // A program page's link pre-selects its program, even over an older draft.
  const designation = state.designation;
  useEffect(() => {
    if (designation && (DESIGNATIONS as readonly string[]).includes(designation)) update({ designation: designation as Designation });
  }, [designation, update]);

  const donorOk = donorSchema.safeParse({ firstName: draft.firstName, lastName: draft.lastName, email: draft.email }).success;
  const step = firstIncompleteStep(GIVE_STEPS[kind], state.step, (s) => (s === "amount" ? amountProblem(draft) === null : s === "details" ? donorOk : s === "payment" ? Boolean(state.ref) : true));

  // Deep-link normalization (spec §9.3): open the first step that isn't complete.
  useEffect(() => {
    if (step !== state.step) hub.replace({ ...state, step });
  }, [step, state, hub]);

  const props = { kind, state, data, draft, update, labels };
  if (step === "amount") return <AmountStep {...props} />;
  if (step === "details") return <DetailsStep {...props} />;
  return <GiftPayment kind={kind} state={state} data={data} draft={draft} labels={labels} amountCents={amountCentsOf(draft) ?? 0} />;
}

