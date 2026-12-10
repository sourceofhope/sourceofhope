"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { StoreStatus } from "@/lib/store/order-rules";
import { moveOrder, type StoreResult } from "./store-actions";

/**
 * The next steps for one order (slice 7.3): mark it processing or
 * fulfilled, or cancel it. Canceling confirms first, names the order and
 * says that it doesn't refund (spec §15).
 */
export function OrderActions({ orderId, number, status, moves }: { orderId: string; number: string; status: StoreStatus; moves: StoreStatus[] }) {
  const t = useTranslations("Staff.store");
  const [isOpen, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<StoreResult | null>(null);
  const [pending, start] = useTransition();
  const [acting, setActing] = useState<StoreStatus | null>(null);
  if (!moves.length) return null;

  const go = (to: StoreStatus, withNote: string | null) =>
    start(async () => {
      setActing(to);
      const next = await moveOrder({ orderId, to, note: withNote });
      setResult(next);
      setActing(null);
      if (next.ok) {
        toast.success(t(`moved.${to as "fulfilled"}`, { number }));
        setOpen(false);
      }
    });

  const forward = moves.filter((m) => m !== "canceled");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        {forward.map((to) => (
          <Button key={to} type="button" size="sm" variant={to === "fulfilled" ? "primary" : "secondary"} loading={pending && acting === to} onClick={() => go(to, null)}>
            {status === "fulfilled" ? t("moveBack") : t(`move.${to as "fulfilled"}`)}
          </Button>
        ))}
        {moves.includes("canceled") ? (
          <Button
            type="button"
            size="sm"
            variant="tertiary"
            onClick={() => {
              setNote("");
              setResult(null);
              setOpen(true);
            }}
          >
            {t("cancel.button")}
          </Button>
        ) : null}
      </div>
      <div aria-live="polite">{isOpen || !result || result.ok ? null : <Alert tone="danger">{t(`errors.${result.error}`)}</Alert>}</div>
      <Dialog
        open={isOpen}
        onOpenChange={(next) => !next && setOpen(false)}
        title={t("cancel.title", { number })}
        description={t("cancel.text")}
        footer={
          <>
            <Button type="button" variant="tertiary" onClick={() => setOpen(false)}>
              {t("cancel.keep")}
            </Button>
            <Button type="button" variant="danger" loading={pending} onClick={() => go("canceled", note.trim() || null)}>
              {t("cancel.confirm", { number })}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label={t("cancel.note")} optional name="note">
            <Textarea value={note} onChange={(e) => setNote(e.currentTarget.value)} rows={3} maxLength={1000} />
          </Field>
          {result && !result.ok ? <Alert tone="danger">{t(`errors.${result.error}`)}</Alert> : null}
        </div>
      </Dialog>
    </div>
  );
}
