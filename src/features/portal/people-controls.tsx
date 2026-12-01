"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Heading } from "@/components/ui/heading";
import { Switch } from "@/components/ui/switch";
import type { PermissionKey } from "@/lib/permissions";
import { deactivate, invite, toggleAdmin, togglePermission, type PeopleResult } from "./people-actions";
import { PERMISSION_GROUPS } from "./permission-groups";

function ResultMessage({ result, saved }: { result: PeopleResult | null; saved?: string }) {
  const t = useTranslations("Staff.people.errors");
  if (!result) return null;
  if (result.ok) return saved ? <Alert tone="success">{saved}</Alert> : null;
  return <Alert tone="danger">{t(result.error)}</Alert>;
}

/** Invite by email (spec §15). New staff start with no toggles. */
export function InviteForm() {
  const t = useTranslations("Staff.people.invite");
  const [result, setResult] = useState<PeopleResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const target = event.currentTarget;
        start(async () => {
          const next = await invite({ name: String(form.get("name") ?? ""), email: String(form.get("email") ?? "") });
          setResult(next);
          if (next.ok) target.reset();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("name")}>
          <Input name="name" autoComplete="off" required />
        </Field>
        <Field label={t("email")}>
          <Input name="email" type="email" autoComplete="off" required />
        </Field>
      </div>
      <p className="m-0 text-sm text-muted">{t("note")}</p>
      <div>
        <Button type="submit" loading={pending}>
          {t("submit")}
        </Button>
      </div>
      <ResultMessage result={result} saved={t("sent")} />
    </form>
  );
}

/** A switch per permission, grouped by area, plus Admin (spec §15). Each change saves at once and is audited. */
export function AccessControls({ staffId, name, granted, isAdmin, canSetAdmin }: { staffId: string; name: string; granted: PermissionKey[]; isAdmin: boolean; canSetAdmin: boolean }) {
  const t = useTranslations("Staff.people");
  const p = useTranslations("Staff.permissions");
  const [on, setOn] = useState(new Set(granted));
  const [admin, setAdminState] = useState(isAdmin);
  const [result, setResult] = useState<PeopleResult | null>(null);
  const [, start] = useTransition();

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="admin-heading" className="flex flex-col gap-2 rounded-md border border-line p-4">
        <Heading level={2} size="xl" id="admin-heading">
          {t("admin.title")}
        </Heading>
        <Alert tone="warning">{t("admin.warning")}</Alert>
        <Switch
          label={t("admin.label", { name })}
          checked={admin}
          disabled={!canSetAdmin}
          onCheckedChange={(checked) =>
            start(async () => {
              const next = await toggleAdmin(staffId, checked);
              setResult(next);
              if (next.ok) setAdminState(checked);
            })
          }
        />
        {!canSetAdmin ? <p className="m-0 text-sm text-muted">{t("admin.onlyAdmins")}</p> : null}
      </section>
      {PERMISSION_GROUPS.map((group) => (
        <section key={group.key} aria-labelledby={`group-${group.key}`} className="flex flex-col gap-1">
          <Heading level={2} size="xl" id={`group-${group.key}`}>
            {t(`groups.${group.key}`)}
          </Heading>
          {group.permissions.map((key) => (
            <Switch
              key={key}
              label={p(`${key.replace(".", "_") as "events_manage"}.label`)}
              description={admin ? t("coveredByAdmin") : p(`${key.replace(".", "_") as "events_manage"}.description`)}
              checked={admin || on.has(key)}
              disabled={admin}
              onCheckedChange={(checked) =>
                start(async () => {
                  const next = await togglePermission(staffId, key, checked);
                  setResult(next);
                  if (next.ok)
                    setOn((current) => {
                      const updated = new Set(current);
                      if (checked) updated.add(key);
                      else updated.delete(key);
                      return updated;
                    });
                })
              }
            />
          ))}
        </section>
      ))}
      <div aria-live="polite">
        <ResultMessage result={result} saved={t("saved")} />
      </div>
    </div>
  );
}

/** Deactivate, behind a confirmation that names the person (spec §15). */
export function DeactivateButton({ staffId, name }: { staffId: string; name: string }) {
  const t = useTranslations("Staff.people.deactivate");
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<PeopleResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <Button type="button" variant="danger" onClick={() => setOpen(true)}>
        {t("button")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => setOpen(next)}
        title={t("title", { name })}
        description={t("text")}
        footer={
          <>
            <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const next = await deactivate(staffId);
                  setResult(next);
                  if (next.ok) setOpen(false);
                })
              }
            >
              {t("confirm", { name })}
            </Button>
          </>
        }
      >
        <ResultMessage result={result && !result.ok ? result : null} />
      </Dialog>
      {result?.ok ? <Alert tone="success">{t("done", { name })}</Alert> : null}
    </>
  );
}
