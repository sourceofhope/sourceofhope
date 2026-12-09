"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { INQUIRY_STATUSES, NOTE_MAX } from "@/lib/giving/inquiry-rules";
import { addNote, saveInquiry, type InquiryResult } from "./inquiry-actions";

const NO_OWNER = "none";

function Problem({ result }: { result: InquiryResult | null }) {
  const t = useTranslations("Staff.inquiries.errors");
  if (!result || result.ok) return null;
  return <Alert tone="danger">{t(result.error)}</Alert>;
}

/** Status and owner, saved together (slice 7.2). Giving a new inquiry an owner assigns it. */
export function InquiryEditor({ inquiryId, status, ownerId, owners }: { inquiryId: string; status: string; ownerId: string | null; owners: { id: string; name: string }[] }) {
  const t = useTranslations("Staff.inquiries");
  const [nextStatus, setStatus] = useState(status);
  const [nextOwner, setOwner] = useState(ownerId ?? NO_OWNER);
  const [result, setResult] = useState<InquiryResult | null>(null);
  const [pending, start] = useTransition();
  const changed = nextStatus !== status || nextOwner !== (ownerId ?? NO_OWNER);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const next = await saveInquiry({ inquiryId, status: nextStatus, ownerId: nextOwner === NO_OWNER ? null : nextOwner });
          setResult(next);
          if (next.ok) toast.success(t("saved"));
        });
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Select
          label={t("fields.status")}
          name="status"
          value={nextStatus}
          onValueChange={(value) => value && setStatus(value)}
          options={INQUIRY_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
        />
        <Select
          label={t("fields.owner")}
          name="owner"
          value={nextOwner}
          onValueChange={(value) => value && setOwner(value)}
          options={[{ value: NO_OWNER, label: t("noOwner") }, ...owners.map((o) => ({ value: o.id, label: o.name }))]}
        />
      </div>
      <Problem result={result} />
      <div>
        <Button type="submit" size="sm" disabled={!changed} loading={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/** A staff note on the inquiry. Notes are kept with the inquiry and can't be edited. */
export function NoteForm({ inquiryId }: { inquiryId: string }) {
  const t = useTranslations("Staff.inquiries");
  const [body, setBody] = useState("");
  const [result, setResult] = useState<InquiryResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const next = await addNote(inquiryId, body);
          setResult(next);
          if (next.ok) {
            setBody("");
            toast.success(t("noteAdded"));
          }
        });
      }}
    >
      <Field label={t("fields.note")} description={t("noteHint")} name="note">
        <Textarea value={body} onChange={(e) => setBody(e.currentTarget.value)} rows={3} maxLength={NOTE_MAX} />
      </Field>
      <Problem result={result} />
      <div>
        <Button type="submit" size="sm" variant="secondary" loading={pending}>
          {t("addNote")}
        </Button>
      </div>
    </form>
  );
}
