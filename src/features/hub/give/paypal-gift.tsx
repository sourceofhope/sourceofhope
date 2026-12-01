"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import type { GiftRequest } from "@/lib/giving/gift";
import { useHub } from "../hub-context";
import { postJson } from "./give-data";

/*
 * PayPal for one-time gifts (spec §9.7). PayPal's own button, so donors see
 * the mark they trust; the server creates and captures the order, and sets
 * the amount. Card payments stay with Stripe, so PayPal's card option is off.
 */

type PayPalButtons = { render: (element: HTMLElement) => Promise<void>; close?: () => Promise<void> };
type PayPalNamespace = {
  Buttons: (options: {
    style?: Record<string, string | number>;
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID: string }) => Promise<void>;
    onCancel?: () => void;
    onError?: (error: unknown) => void;
  }) => PayPalButtons;
};

let sdk: Promise<PayPalNamespace> | null = null;

function loadSdk(clientId: string): Promise<PayPalNamespace> {
  sdk ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const params = new URLSearchParams({ "client-id": clientId, currency: "USD", intent: "capture", components: "buttons", "disable-funding": "card,credit,paylater" });
    script.src = `https://www.paypal.com/sdk/js?${params}`;
    script.async = true;
    script.onload = () => {
      const paypal = (window as unknown as { paypal?: PayPalNamespace }).paypal;
      if (paypal) resolve(paypal);
      else reject(new Error("PayPal SDK missing"));
    };
    script.onerror = () => {
      sdk = null;
      reject(new Error("PayPal SDK failed to load"));
    };
    document.head.appendChild(script);
  });
  return sdk;
}

export function PayPalGift({ clientId, request, onPaid }: { clientId: string; request: GiftRequest; onPaid: (publicRef: string) => void }) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef({ request, onPaid });
  const [problem, setProblem] = useState<"load" | "failed" | "cancelled" | null>(null);

  useEffect(() => {
    latest.current = { request, onPaid };
  });

  useEffect(() => {
    let buttons: PayPalButtons | null = null;
    let active = true;
    loadSdk(clientId)
      .then((paypal) => {
        if (!active || !container.current) return;
        let publicRef = "";
        buttons = paypal.Buttons({
          style: { layout: "horizontal", color: "gold", shape: "rect", label: "paypal", height: 44, tagline: 0 },
          createOrder: async () => {
            setProblem(null);
            const result = await postJson<{ orderId: string; publicRef: string }>("/api/give/paypal/order", latest.current.request);
            if (!result.ok) {
              setProblem("failed");
              throw new Error("order failed");
            }
            publicRef = result.data.publicRef;
            hub.setBusy(true);
            return result.data.orderId;
          },
          onApprove: async ({ orderID }) => {
            const result = await postJson<{ publicRef: string; status: string }>("/api/give/paypal/capture", { orderId: orderID });
            hub.setBusy(false);
            if (!result.ok || result.data.status !== "succeeded") return setProblem("failed");
            latest.current.onPaid(result.data.publicRef || publicRef);
          },
          onCancel: () => {
            hub.setBusy(false);
            setProblem("cancelled");
          },
          onError: () => {
            hub.setBusy(false);
            setProblem("failed");
          },
        });
        return buttons.render(container.current);
      })
      .catch(() => active && setProblem("load"));
    return () => {
      active = false;
      void buttons?.close?.();
    };
  }, [clientId, hub]);

  return (
    <div className="flex flex-col gap-3 border-t border-line-soft pt-5">
      <p className="m-0 text-sm font-semibold text-muted">{t("payment.orPayPal")}</p>
      <div ref={container} className="min-h-11" />
      {problem === "cancelled" ? <Alert tone="info">{t("payment.paypalCancelled")}</Alert> : null}
      {problem === "failed" || problem === "load" ? <Alert tone="danger">{t(problem === "load" ? "payment.paypalUnavailable" : "payment.failed")}</Alert> : null}
    </div>
  );
}
