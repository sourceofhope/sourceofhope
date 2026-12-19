"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useFieldArray, type FieldErrors } from "react-hook-form";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Alert } from "@/components/ui/alert";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox, ErrorSummary, Field, Input, Textarea, useZodForm } from "@/components/ui/field";
import { Heading } from "@/components/ui/heading";
import { RadioCards } from "@/components/ui/radio-cards";
import { Select } from "@/components/ui/select";
import { PROGRAM_KEYS } from "@/content/programs";
import { useRouter } from "@/i18n/navigation";
import { eventFormSchema, LANGUAGE_KEYS, NEED_KEYS, slugify, type EventForm } from "@/lib/events/editor-schema";
import { QUESTION_KINDS } from "@/lib/events/questions";
import { saveEventAction, type SaveResult } from "./event-actions";
import { EventPreview } from "./event-preview";

type Props = {
  id: string | null;
  initial: EventForm;
  lockedShifts: string[];
  programs: { key: string; name: string }[];
  imageBase: { projectId: string; dataset: string } | null;
  canUpload: boolean;
  /** From the agreement library: optional ones are checkboxes; `always` ones every volunteer signs anyway. */
  agreements: { key: string; name: string; always: boolean }[];
};

const SECTION = "flex flex-col gap-4 rounded-md border border-line p-5";

function flatErrors(errors: FieldErrors<EventForm>, prefix = ""): { path: string; message: string }[] {
  const out: { path: string; message: string }[] = [];
  for (const [key, value] of Object.entries(errors)) {
    if (!value) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof (value as { message?: unknown }).message === "string") out.push({ path, message: (value as { message: string }).message });
    else if (typeof value === "object") out.push(...flatErrors(value as FieldErrors<EventForm>, path));
  }
  return out;
}

/** The event editor (slice 5.3, spec §15): Basics · Guest info · Volunteer info · Image, with a live preview. */
export function EventEditor({ id, initial, lockedShifts, programs, imageBase, canUpload, agreements }: Props) {
  const t = useTranslations("Staff.editor");
  const router = useRouter();
  const form = useZodForm(eventFormSchema, { defaultValues: initial });
  const shifts = useFieldArray({ control: form.control, name: "shifts" });
  const questions = useFieldArray({ control: form.control, name: "questions" });
  const [slugEdited, setSlugEdited] = useState(Boolean(id));
  const [result, setResult] = useState<SaveResult | null>(null);
  const [uploading, setUploading] = useState<"idle" | "busy" | "failed" | "notConnected">("idle");
  const [saving, start] = useTransition();
  const values = form.watch() as EventForm;
  const errors = form.formState.errors;
  const err = (message?: string) => (message ? t(`errors.${message}` as "errors.required") : undefined);
  const fieldId = (path: string) => `event-${path.replace(/\./g, "-")}`;
  const summary = flatErrors(errors).map((e) => ({ fieldId: fieldId(e.path), message: `${t(`labels.${e.path.split(".").pop()}` as "labels.title")}: ${err(e.message)}` }));

  const toggleIn = <K extends "needCategories" | "languages" | "requiredAgreements">(name: K, key: EventForm[K][number], on: boolean) => {
    const current = (form.getValues(name) ?? []) as string[];
    const next = on ? [...new Set([...current, key])] : current.filter((k) => k !== key);
    // The schema validates the list on submit; the generic path type can't follow K here.
    form.setValue(name, next as never, { shouldDirty: true });
  };

  async function upload(file: File) {
    setUploading("busy");
    const body = new FormData();
    body.set("file", file);
    const response = await fetch("/api/staff/events/image", { method: "POST", body }).catch(() => null);
    if (!response?.ok) return setUploading(response?.status === 503 ? "notConnected" : "failed");
    const { assetId } = (await response.json()) as { assetId: string };
    form.setValue("imageAsset", assetId, { shouldDirty: true });
    setUploading("idle");
  }

  return (
    <div className="grid gap-8 lg:grid-cols-5">
      <form
        noValidate
        className="flex flex-col gap-6 lg:col-span-3"
        onSubmit={form.handleSubmit((data) =>
          start(async () => {
            const saved = await saveEventAction(data, id);
            setResult(saved);
            if (saved.ok && !id) router.push(`/staff/events/${saved.id}?created=1`);
            else if (saved.ok) router.refresh();
          }),
        )}
      >
        {form.formState.submitCount > 0 && summary.length ? <ErrorSummary errors={summary} /> : null}

        <fieldset className={SECTION}>
          <legend className="px-1">
            <Heading level={2} size="xl">
              {t("sections.basics")}
            </Heading>
          </legend>
          <Field label={t("labels.title")} error={err(errors.title?.message)}>
            <Input
              id={fieldId("title")}
              {...form.register("title", {
                onChange: (event) => {
                  if (!slugEdited) form.setValue("slug", slugify(event.target.value));
                },
              })}
            />
          </Field>
          <Field label={t("labels.slug")} description={t("hints.slug")} error={err(errors.slug?.message)}>
            <Input id={fieldId("slug")} {...form.register("slug", { onChange: () => setSlugEdited(true) })} />
          </Field>
          <RadioCards
            label={t("labels.ownership")}
            layout="grid"
            options={[
              { value: "tsoh", label: t("ownership.tsoh") },
              { value: "partner", label: t("ownership.partner") },
            ]}
            value={values.ownership}
            onValueChange={(value) => form.setValue("ownership", value as EventForm["ownership"], { shouldDirty: true })}
          />
          {values.ownership === "partner" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("labels.partnerName")} error={err(errors.partnerName?.message)}>
                <Input id={fieldId("partnerName")} {...form.register("partnerName")} />
              </Field>
              <Field label={t("labels.partnerSignupUrl")} error={err(errors.partnerSignupUrl?.message)}>
                <Input id={fieldId("partnerSignupUrl")} type="url" {...form.register("partnerSignupUrl")} />
              </Field>
            </div>
          ) : null}
          <Select
            label={t("labels.programKey")}
            optional
            options={[{ value: "", label: t("noProgram") }, ...PROGRAM_KEYS.map((key) => ({ value: key, label: programs.find((p) => p.key === key)?.name ?? key }))]}
            value={values.programKey}
            onValueChange={(value) => form.setValue("programKey", (value ?? "") as EventForm["programKey"], { shouldDirty: true })}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("labels.date")} error={err(errors.date?.message)}>
              <Input id={fieldId("date")} type="date" {...form.register("date")} />
            </Field>
            <Field label={t("labels.startTime")} error={err(errors.startTime?.message)}>
              <Input id={fieldId("startTime")} type="time" {...form.register("startTime")} />
            </Field>
            <Field label={t("labels.endTime")} description={t("hints.central")} error={err(errors.endTime?.message)}>
              <Input id={fieldId("endTime")} type="time" {...form.register("endTime")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("labels.venueName")} optional>
              <Input id={fieldId("venueName")} {...form.register("venueName")} />
            </Field>
            <Field label={t("labels.address")} optional>
              <Input id={fieldId("address")} autoComplete="off" {...form.register("address")} />
            </Field>
          </div>
          <Field label={t("labels.summary")} description={t("hints.summary")} error={err(errors.summary?.message)}>
            <Textarea id={fieldId("summary")} rows={2} maxLength={300} {...form.register("summary")} />
          </Field>
          <Field label={t("labels.description")} optional error={err(errors.description?.message)}>
            <Textarea id={fieldId("description")} rows={5} maxLength={4000} {...form.register("description")} />
          </Field>
        </fieldset>

        <fieldset className={SECTION}>
          <legend className="px-1">
            <Heading level={2} size="xl">
              {t("sections.guest")}
            </Heading>
          </legend>
          <Checkbox label={t("labels.openToPublic")} description={t("hints.openToPublic")} checked={values.openToPublic} onCheckedChange={(checked) => form.setValue("openToPublic", checked === true, { shouldDirty: true })} />
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="mb-1 font-semibold">{t("labels.needCategories")}</legend>
            {NEED_KEYS.map((key) => (
              <Checkbox key={key} label={t(`needs.${key}`)} checked={values.needCategories.includes(key)} onCheckedChange={(checked) => toggleIn("needCategories", key, checked === true)} />
            ))}
          </fieldset>
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="mb-1 font-semibold">{t("labels.languages")}</legend>
            {LANGUAGE_KEYS.map((key) => (
              <Checkbox key={key} label={t(`languages.${key}`)} checked={values.languages.includes(key)} onCheckedChange={(checked) => toggleIn("languages", key, checked === true)} />
            ))}
          </fieldset>
          <Field label={t("labels.guestWho")} optional>
            <Textarea id={fieldId("guestWho")} rows={2} {...form.register("guestWho")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("labels.guestBring")} optional>
              <Input id={fieldId("guestBring")} {...form.register("guestBring")} />
            </Field>
            <Field label={t("labels.guestCost")} optional>
              <Input id={fieldId("guestCost")} {...form.register("guestCost")} />
            </Field>
          </div>
          <Field label={t("labels.accessibility")} optional>
            <Textarea id={fieldId("accessibility")} rows={2} {...form.register("accessibility")} />
          </Field>
        </fieldset>

        <fieldset className={SECTION} disabled={values.ownership === "partner"}>
          <legend className="px-1">
            <Heading level={2} size="xl">
              {t("sections.volunteer")}
            </Heading>
          </legend>
          {values.ownership === "partner" ? <Alert tone="info">{t("hints.partnerShifts")}</Alert> : null}
          {errors.shifts?.message ? <Alert tone="danger">{err(errors.shifts.message)}</Alert> : null}
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {shifts.fields.map((field, index) => {
              const locked = Boolean(field.id && values.shifts[index]?.id && lockedShifts.includes(values.shifts[index].id!));
              const shiftErrors = errors.shifts?.[index];
              return (
                <li key={field.id} className="grid items-end gap-3 rounded-md bg-surface-muted p-3 sm:grid-cols-12">
                  <div className="sm:col-span-4">
                    <Field label={t("labels.label")} error={err(shiftErrors?.label?.message)}>
                      <Input id={fieldId(`shifts.${index}.label`)} {...form.register(`shifts.${index}.label`)} />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label={t("labels.shiftStart")} error={err(shiftErrors?.startTime?.message)}>
                      <Input id={fieldId(`shifts.${index}.startTime`)} type="time" {...form.register(`shifts.${index}.startTime`)} />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <Field label={t("labels.shiftEnd")} error={err(shiftErrors?.endTime?.message)}>
                      <Input id={fieldId(`shifts.${index}.endTime`)} type="time" {...form.register(`shifts.${index}.endTime`)} />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label={t("labels.capacity")} error={err(shiftErrors?.capacity?.message)}>
                      <Input id={fieldId(`shifts.${index}.capacity`)} type="number" inputMode="numeric" min={1} {...form.register(`shifts.${index}.capacity`, { valueAsNumber: true })} />
                    </Field>
                  </div>
                  <div className="sm:col-span-1">
                    <IconButton label={locked ? t("shiftLocked") : t("removeShift", { label: values.shifts[index]?.label || index + 1 })} icon={<TrashIcon aria-hidden="true" />} disabled={locked} onClick={() => shifts.remove(index)} />
                  </div>
                </li>
              );
            })}
          </ul>
          <div>
            <Button type="button" variant="secondary" size="sm" onClick={() => shifts.append({ label: "", startTime: values.startTime, endTime: values.endTime, capacity: 10 })}>
              <PlusIcon aria-hidden="true" />
              {t("addShift")}
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("labels.minAge")} optional>
              <Input id={fieldId("minAge")} type="number" inputMode="numeric" min={0} {...form.register("minAge", { setValueAs: (v: string) => (v === "" || v === null ? null : Number(v)) })} />
            </Field>
            <Field label={t("labels.accompanyUnderAge")} error={err(errors.accompanyUnderAge?.message)}>
              <Input id={fieldId("accompanyUnderAge")} type="number" inputMode="numeric" min={0} {...form.register("accompanyUnderAge", { valueAsNumber: true })} />
            </Field>
            <Field label={t("labels.cutoffHours")} description={t("hints.cutoff")} error={err(errors.cutoffHours?.message)}>
              <Input id={fieldId("cutoffHours")} type="number" inputMode="numeric" min={0} {...form.register("cutoffHours", { valueAsNumber: true })} />
            </Field>
          </div>
          <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
            <legend className="mb-1 font-semibold">{t("labels.requiredAgreements")}</legend>
            {agreements.some((a) => a.always) ? (
              <p className="m-0 text-sm text-ink-soft">{t("hints.alwaysSigned", { names: agreements.filter((a) => a.always).map((a) => a.name).join(", ") })}</p>
            ) : null}
            {agreements
              .filter((a) => !a.always)
              .map(({ key, name }) => (
                <Checkbox key={key} label={name} checked={values.requiredAgreements.includes(key)} onCheckedChange={(checked) => toggleIn("requiredAgreements", key, checked === true)} />
              ))}
          </fieldset>
          <Field label={t("labels.volunteerExpect")} optional>
            <Textarea id={fieldId("volunteerExpect")} rows={3} {...form.register("volunteerExpect")} />
          </Field>
          <Field label={t("labels.volunteerWear")} optional>
            <Input id={fieldId("volunteerWear")} {...form.register("volunteerWear")} />
          </Field>
        </fieldset>

        <fieldset className={SECTION} disabled={values.ownership === "partner"}>
          <legend className="px-1">
            <Heading level={2} size="xl">
              {t("sections.questions")}
            </Heading>
          </legend>
          <p className="m-0 text-sm text-ink-soft">{t("hints.questions")}</p>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {questions.fields.map((field, index) => {
              const q = values.questions[index];
              const qErrors = errors.questions?.[index];
              const name = q?.label || t("questionNumber", { n: index + 1 });
              return (
                <li key={field.id} className="flex flex-col gap-3 rounded-md bg-surface-muted p-3">
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-7">
                      <Field label={t("labels.question")} error={err(qErrors?.label?.message)}>
                        <Input id={fieldId(`questions.${index}.label`)} {...form.register(`questions.${index}.label`)} />
                      </Field>
                    </div>
                    <div className="sm:col-span-5">
                      <Select
                        label={t("labels.answerType")}
                        name={`questions.${index}.kind`}
                        options={QUESTION_KINDS.map((kind) => ({ value: kind, label: t(`questionKinds.${kind}`) }))}
                        value={q?.kind ?? "text"}
                        onValueChange={(kind) => kind && form.setValue(`questions.${index}.kind`, kind, { shouldDirty: true })}
                      />
                    </div>
                  </div>
                  {q?.kind === "choice" ? (
                    <Field label={t("labels.choices")} description={t("hints.choices")} error={err(qErrors?.options?.message)}>
                      <Textarea
                        id={fieldId(`questions.${index}.options`)}
                        rows={3}
                        value={q.options.join("\n")}
                        onChange={(e) =>
                          form.setValue(
                            `questions.${index}.options`,
                            e.currentTarget.value.split("\n").map((line) => line.trim()).filter(Boolean),
                            { shouldDirty: true },
                          )
                        }
                      />
                    </Field>
                  ) : null}
                  <Field label={t("labels.questionHelp")} optional>
                    <Input id={fieldId(`questions.${index}.help`)} {...form.register(`questions.${index}.help`)} />
                  </Field>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <Checkbox label={t("labels.questionRequired")} checked={q?.required ?? false} onCheckedChange={(on) => form.setValue(`questions.${index}.required`, on === true, { shouldDirty: true })} />
                    <span className="flex gap-1">
                      <IconButton label={t("moveUp", { name })} icon={<ArrowUpIcon aria-hidden="true" />} disabled={index === 0} onClick={() => questions.move(index, index - 1)} />
                      <IconButton label={t("moveDown", { name })} icon={<ArrowDownIcon aria-hidden="true" />} disabled={index === questions.fields.length - 1} onClick={() => questions.move(index, index + 1)} />
                      <IconButton label={t("removeQuestion", { name })} icon={<TrashIcon aria-hidden="true" />} onClick={() => questions.remove(index)} />
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {questions.fields.length < 15 ? (
            <div>
              <Button type="button" variant="secondary" size="sm" onClick={() => questions.append({ id: null, label: "", help: "", kind: "text", options: [], required: false })}>
                <PlusIcon aria-hidden="true" />
                {t("addQuestion")}
              </Button>
            </div>
          ) : null}
        </fieldset>

        <fieldset className={SECTION}>
          <legend className="px-1">
            <Heading level={2} size="xl">
              {t("sections.image")}
            </Heading>
          </legend>
          {canUpload ? (
            <Field label={t("labels.image")} description={t("hints.image")}>
              <Input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) void upload(file);
                }}
              />
            </Field>
          ) : (
            <Alert tone="info">{t("hints.imageNotConnected")}</Alert>
          )}
          {uploading === "busy" ? <p className="m-0 text-sm text-muted">{t("uploading")}</p> : null}
          {uploading === "failed" || uploading === "notConnected" ? <Alert tone="danger">{t(uploading === "failed" ? "uploadFailed" : "hints.imageNotConnected")}</Alert> : null}
          {values.imageAsset ? (
            <>
              <Field label={t("labels.imageAlt")} description={t("hints.imageAlt")} error={err(errors.imageAlt?.message)}>
                <Input id={fieldId("imageAlt")} {...form.register("imageAlt")} />
              </Field>
              <Checkbox label={t("labels.imageConsent")} description={t("hints.imageConsent")} checked={values.imageConsent} onCheckedChange={(checked) => form.setValue("imageConsent", checked === true, { shouldDirty: true })} />
            </>
          ) : null}
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={saving}>
            {id ? t("save") : t("create")}
          </Button>
          {result && !result.ok ? <Alert tone="danger">{t(`saveErrors.${result.error}`)}</Alert> : null}
          {result?.ok && id ? (
            <p role="status" className="m-0 text-sm font-semibold text-success">
              {t("saved")}
            </p>
          ) : null}
        </div>
      </form>

      <aside aria-label={t("preview.label")} className="lg:col-span-2">
        <div className="lg:sticky lg:top-6">
          <EventPreview event={values} programs={programs} imageBase={imageBase} />
        </div>
      </aside>
    </div>
  );
}
