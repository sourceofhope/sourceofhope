"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { useRouter } from "@/i18n/navigation";
import { cancelVolunteer, resendAgreement, restoreVolunteer, type VolunteerResult } from "./volunteer-actions";

/** Event, shift and status filters: each change reloads the roster with the new query. */
export function RosterFilters({
  events,
  shifts,
  eventId,
  shiftId,
  status,
  statuses,
}: {
  events: { value: string; label: string }[];
  shifts: { value: string; label: string }[];
  eventId: string;
  shiftId: string | null;
  status: string | null;
  statuses: { value: string; label: string }[];
}) {
  const t = useTranslations("Staff.volunteers.filters");
  const router = useRouter();
  const go = (next: { event?: string; shift?: string | null; status?: string | null }) => {
    const params = new URLSearchParams();
    const event = next.event ?? eventId;
    params.set("event", event);
    const shift = next.event && next.event !== eventId ? null : next.shift === undefined ? shiftId : next.shift;
    if (shift) params.set("shift", shift);
    const st = next.status === undefined ? status : next.status;
    if (st) params.set("status", st);
    router.replace(`/staff/volunteers?${params.toString()}`);
  };
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Select label={t("event")} name="event" options={events} value={eventId} onValueChange={(v) => v && go({ event: v })} />
      <Select label={t("shift")} name="shift" options={[{ value: "all", label: t("allShifts") }, ...shifts]} value={shiftId ?? "all"} onValueChange={(v) => go({ shift: v === "all" ? null : v })} />
      <Select label={t("status")} name="status" options={[{ value: "all", label: t("allStatuses") }, ...statuses]} value={status ?? "all"} onValueChange={(v) => go({ status: v === "all" ? null : v })} />
    </div>
  );
}

function ErrorMessage({ result }: { result: VolunteerResult<unknown> | null }) {
  const t = useTranslations("Staff.volunteers.errors");
  if (!result || result.ok) return null;
  return <Alert tone="danger">{t(result.error)}</Alert>;
}

/** Resend, Cancel and Restore for one person. Cancel and Restore confirm first and name the person (spec §15). */
export function RosterRowActions({ registrationId, name, resend, cancel, restore }: { registrationId: string; name: string; resend: boolean; cancel: boolean; restore: boolean }) {
  const t = useTranslations("Staff.volunteers");
  // The mode outlives the open flag so the closing dialog keeps its words.
  const [mode, setMode] = useState<"cancel" | "restore">("cancel");
  const [isOpen, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<VolunteerResult<unknown> | null>(null);
  const [pending, start] = useTransition();
  if (!resend && !cancel && !restore) return null;

  const open = (which: "cancel" | "restore") => {
    setReason("");
    setResult(null);
    setMode(which);
    setOpen(true);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {resend ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={pending && !isOpen}
            onClick={() =>
              start(async () => {
                const next = await resendAgreement(registrationId);
                setResult(next);
                if (next.ok) toast.success(t("resend.sent", { name }));
              })
            }
          >
            {t("resend.button")}
          </Button>
        ) : null}
        {restore ? (
          <Button type="button" size="sm" variant="secondary" onClick={() => open("restore")}>
            {t("restore.button")}
          </Button>
        ) : null}
        {cancel ? (
          <Button type="button" size="sm" variant="tertiary" onClick={() => open("cancel")}>
            {t("cancel.button")}
          </Button>
        ) : null}
      </div>
      <div aria-live="polite">
        {isOpen ? null : <ErrorMessage result={result} />}
      </div>

      <Dialog
        open={isOpen}
        onOpenChange={(next) => !next && setOpen(false)}
        title={mode === "restore" ? t("restore.title", { name }) : t("cancel.title", { name })}
        description={mode === "restore" ? t("restore.text") : t("cancel.text")}
        footer={
          <>
            <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
              {mode === "restore" ? t("restore.keep") : t("cancel.keep")}
            </Button>
            <Button
              type="button"
              variant={mode === "restore" ? "primary" : "danger"}
              loading={pending}
              onClick={() =>
                start(async () => {
                  if (mode === "restore") {
                    const next = await restoreVolunteer(registrationId, reason);
                    setResult(next);
                    if (next.ok) {
                      toast.success(t("restore.done", { name }));
                      setOpen(false);
                    }
                  } else {
                    const next = await cancelVolunteer(registrationId, reason || undefined);
                    setResult(next);
                    if (next.ok) {
                      const cascaded = next.value?.cascaded ?? [];
                      toast.success(cascaded.length ? t("cancel.doneCascade", { name, others: cascaded.join(", ") }) : t("cancel.done", { name }));
                      setOpen(false);
                    }
                  }
                })
              }
            >
              {mode === "restore" ? t("restore.confirm", { name }) : t("cancel.confirm", { name })}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field
            label={mode === "restore" ? t("restore.reason") : t("cancel.reason")}
            description={mode === "restore" ? t("restore.reasonHint") : undefined}
            optional={mode !== "restore"}
            name="reason"
          >
            <Textarea value={reason} onChange={(e) => setReason(e.currentTarget.value)} rows={3} maxLength={500} />
          </Field>
          <ErrorMessage result={result} />
        </div>
      </Dialog>
    </div>
  );
}
