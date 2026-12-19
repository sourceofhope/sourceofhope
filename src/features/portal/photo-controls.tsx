"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { TrashIcon } from "@heroicons/react/24/outline";
import { Alert } from "@/components/ui/alert";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { StaffPhoto } from "@/lib/events/photos";
import { addPhotos, removePhoto, savePhoto } from "./photo-actions";

/**
 * Upload photos to an event (design review 2026-12-12): each file goes to
 * Sanity through the image route, then they're added together, cleared for
 * the public album only when staff confirm everyone pictured agreed.
 */
export function PhotoUploader({ eventId }: { eventId: string }) {
  const t = useTranslations("Staff.photos");
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-col gap-4 rounded-md border border-line p-5"
      onSubmit={(event) => {
        event.preventDefault();
        setFailed(false);
        start(async () => {
          const assetIds: string[] = [];
          for (const [i, file] of files.entries()) {
            setProgress(t("uploading", { n: i + 1, total: files.length }));
            const body = new FormData();
            body.set("file", file);
            const response = await fetch("/api/staff/events/image", { method: "POST", body }).catch(() => null);
            const data = (await response?.json().catch(() => null)) as { assetId?: string } | null;
            if (data?.assetId) assetIds.push(data.assetId);
          }
          setProgress(null);
          if (!assetIds.length) return setFailed(true);
          const result = await addPhotos({ eventId, assetIds, consentCleared: consent });
          if (!result.ok) return setFailed(true);
          toast.success(t("added", { count: assetIds.length }));
          if (assetIds.length < files.length) setFailed(true);
          setFiles([]);
          setConsent(false);
          (event.target as HTMLFormElement).reset();
          router.refresh();
        });
      }}
    >
      <Field label={t("choose")} description={t("chooseHint")}>
        <Input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles(Array.from(e.currentTarget.files ?? []))} />
      </Field>
      <Checkbox label={t("consent")} description={t("consentHint")} checked={consent} onCheckedChange={(on) => setConsent(on === true)} />
      {progress ? <p className="m-0 text-sm text-ink-soft" aria-live="polite">{progress}</p> : null}
      {failed ? <Alert tone="danger">{t("uploadFailed")}</Alert> : null}
      <div>
        <Button type="submit" loading={pending} disabled={!files.length}>
          {t("add")}
        </Button>
      </div>
    </form>
  );
}

/** One photo: its alt text and whether it's cleared for the public album; saves on Save, removes after a confirm. */
export function PhotoRow({ eventId, photo, index }: { eventId: string; photo: StaffPhoto; index: number }) {
  const t = useTranslations("Staff.photos");
  const router = useRouter();
  const [alt, setAlt] = useState(photo.alt);
  const [consent, setConsent] = useState(photo.consentCleared);
  const [pending, start] = useTransition();
  const name = t("photoN", { n: index + 1 });
  const changed = alt !== photo.alt || consent !== photo.consentCleared;

  return (
    <li className="flex flex-col gap-3 rounded-md border border-line p-3 sm:flex-row sm:items-start">
      {photo.src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small staff thumbnail straight from Sanity's CDN.
        <img src={`${photo.src}?w=320&h=240&fit=crop&auto=format`} alt={alt || name} width={160} height={120} className="h-30 w-40 shrink-0 rounded-sm bg-surface-muted object-cover" />
      ) : (
        <span className="grid h-30 w-40 shrink-0 place-items-center rounded-sm bg-surface-muted text-sm text-ink-soft">{name}</span>
      )}
      <div className="flex grow flex-col gap-2">
        <Field label={t("alt", { name })} description={t("altHint")}>
          <Input value={alt} maxLength={200} onChange={(e) => setAlt(e.currentTarget.value)} />
        </Field>
        <Checkbox label={t("consentOne")} checked={consent} onCheckedChange={(on) => setConsent(on === true)} />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            loading={pending}
            disabled={!changed}
            onClick={() =>
              start(async () => {
                const result = await savePhoto({ eventId, photoId: photo.id, alt, consentCleared: consent });
                if (result.ok) {
                  toast.success(t("saved", { name }));
                  router.refresh();
                } else toast.error(t("failed"));
              })
            }
          >
            {t("save")}
          </Button>
          <IconButton
            label={t("remove", { name })}
            icon={<TrashIcon aria-hidden="true" />}
            onClick={() =>
              start(async () => {
                if (!window.confirm(t("removeConfirm", { name }))) return;
                const result = await removePhoto({ eventId, photoId: photo.id });
                if (result.ok) {
                  toast.success(t("removed", { name }));
                  router.refresh();
                } else toast.error(t("failed"));
              })
            }
          />
        </div>
      </div>
    </li>
  );
}
