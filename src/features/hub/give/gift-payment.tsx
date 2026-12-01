"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Appearance, Stripe } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ORGANIZATION } from "@/content/organization";
import { formatMoney } from "@/i18n/format";
import type { AppLocale } from "@/i18n/locales";
import { chargeCents } from "@/lib/giving/gift";
import { hubSearch, type GiveType, type HubState } from "@/lib/hub-url";
import { useHub } from "../hub-context";
import { HubLoading, HubStep, HubTitle } from "../hub-frame";
import { HubError } from "../hub-states";
import { postJson, type GiveData } from "./give-data";
import { giftRequest, type GiftDraft } from "./gift-flow";
import { PayPalGift } from "./paypal-gift";

type GiveState = Extract<HubState, { action: "give" }>;
type Session = { signature: string; publicRef: string; clientSecret: string; chargeCents: number };

const stripes = new Map<string, Promise<Stripe | null>>();
function stripeFor(key: string) {
  if (!stripes.has(key)) stripes.set(key, loadStripe(key));
  return stripes.get(key)!;
}

/** Stripe's form in our colors, read from the design tokens at runtime. */
function appearance(): Appearance {
  const css = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    theme: "stripe",
    variables: {
      colorPrimary: token("--color-action", "#1d4ed8"),
      colorText: token("--color-ink", "#0b1026"),
      colorDanger: token("--color-danger", "#b42318"),
      fontFamily: "Helvetica, Arial, sans-serif",
      fontSizeBase: "16px",
      borderRadius: "6px",
    },
  };
}

// Sessions live in memory only, never in storage (spec §9.3: drafts never keep payment details).
const sessions = new Map<string, Session>();

function PayButton({ label, done, onPaid }: { label: string; done: HubState; onPaid: () => void }) {
  const t = useTranslations("Hub.give");
  const stripe = useStripe();
  const elements = useElements();
  const hub = useHub();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {error ? (
        <div className="w-full">
          <Alert tone="danger" title={t("payment.declinedTitle")}>
            <p className="m-0">{error}</p>
          </Alert>
        </div>
      ) : null}
      <Button
        type="button"
        size="lg"
        loading={busy}
        disabled={!stripe || !elements}
        onClick={async () => {
          if (!stripe || !elements) return;
          setBusy(true);
          setError(null);
          // There's no "are you sure?" anywhere except once a payment has started (spec §9.3).
          hub.setBusy(true);
          const submitted = await elements.submit();
          if (submitted.error) {
            setBusy(false);
            hub.setBusy(false);
            return;
          }
          const result = await stripe.confirmPayment({
            elements,
            confirmParams: { return_url: `${window.location.origin}${window.location.pathname}${hubSearch(done, window.location.search)}` },
            redirect: "if_required",
          });
          hub.setBusy(false);
          setBusy(false);
          if (result.error) {
            // Stripe's message is plain and specific ("Your card was declined."); the form stays open.
            setError(result.error.message ?? t("payment.failed"));
            return;
          }
          onPaid();
        }}
      >
        {label}
      </Button>
    </>
  );
}

export type StripeStepProps = {
  /** Which flow's session this is (one per flow while the Hub is open). */
  sessionKey: string;
  type: GiveType;
  state: GiveState;
  labels: string[];
  current: number;
  parent: HubState;
  label: string;
  /** "$100 one-time gift to Where it's needed most". */
  summary: string;
  payLabel: string;
  startUrl: string;
  /** What the start endpoint prices; changes create a new payment. */
  body: object;
  stripeKey: string | null;
  billing: { name: string; email: string };
  /** Other ways to pay under the card form (PayPal for one-time gifts). */
  extra?: (finish: (publicRef: string) => void) => ReactNode;
};

/** A Stripe payment step: start on the server, the Payment Element, then the done step (spec §9.7). */
export function StripePaymentStep({ sessionKey, type, state, labels, current, parent, label, summary, payLabel, startUrl, body, stripeKey, billing, extra }: StripeStepProps) {
  const t = useTranslations("Hub.give");
  const hub = useHub();
  const locale = useLocale();
  const signature = JSON.stringify({ ...body, attribution: null });
  const [session, setSession] = useState<Session | null>(() => (sessions.get(sessionKey)?.signature === signature ? sessions.get(sessionKey)! : null));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!stripeKey || (session && session.signature === signature)) return;
    let cancelled = false;
    postJson<Omit<Session, "signature">>(startUrl, body).then((result) => {
      if (cancelled) return;
      if (!result.ok) return setFailed(true);
      const next = { ...result.data, signature };
      sessions.set(sessionKey, next);
      setSession(next);
    });
    return () => {
      cancelled = true;
    };
    // `body` is captured through `signature`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stripeKey, signature, session, startUrl, sessionKey, attempt]);

  const done = (publicRef: string): HubState => ({ action: "give", type, designation: state.designation, step: "done", ref: publicRef });
  const finish = (publicRef: string) => {
    sessions.delete(sessionKey);
    void hub.complete(done(publicRef));
  };

  const frame = (content: ReactNode, actions?: ReactNode) => (
    <HubStep label={label} steps={labels} current={current} parent={parent} actions={actions}>
      <HubTitle intro={summary}>{t("payment.title")}</HubTitle>
      {content}
    </HubStep>
  );

  if (!stripeKey) return frame(<Alert tone="info" title={t("payment.unavailableTitle")}>{t("payment.unavailable", { phone: ORGANIZATION.phone.display })}</Alert>);
  if (failed)
    return frame(
      <HubError
        onRetry={() => {
          setFailed(false);
          setSession(null);
          setAttempt((n) => n + 1);
        }}
      />,
    );
  if (!session) return frame(<HubLoading />);

  return (
    <Elements stripe={stripeFor(stripeKey)} options={{ clientSecret: session.clientSecret, appearance: appearance(), locale: locale.startsWith("es") ? "es-419" : "en" }}>
      {frame(
        <>
          <PaymentElement options={{ layout: "tabs", defaultValues: { billingDetails: billing } }} />
          {extra?.(finish)}
          <p className="m-0 text-sm text-muted">{t("payment.secure")}</p>
        </>,
        <PayButton label={payLabel} done={done(session.publicRef)} onPaid={() => finish(session.publicRef)} />,
      )}
    </Elements>
  );
}

/** Give one-time or monthly, step 3 (spec §9.7). */
export function GiftPayment({ kind, state, data, draft, labels, amountCents }: { kind: "once" | "monthly"; state: GiveState; data: GiveData; draft: GiftDraft; labels: string[]; amountCents: number }) {
  const t = useTranslations("Hub.give");
  const locale = useLocale();
  const request = useMemo(() => giftRequest(kind, draft, locale), [kind, draft, locale]);
  const total = chargeCents(amountCents, draft.coverFee);
  const money = formatMoney(total / 100, locale as AppLocale, { cents: total % 100 !== 0 });
  const designation = draft.designation === "general" ? t("amount.general") : (data.programs.find((p) => p.key === draft.designation)?.name ?? "");
  const paypal = kind === "once" ? data.payments.paypalClientId : null;

  return (
    <StripePaymentStep
      sessionKey={`gift:${kind}`}
      type={kind}
      state={state}
      labels={labels}
      current={3}
      parent={{ ...state, step: "details" }}
      label={t(`types.${kind}.label`)}
      summary={t(`payment.summary.${kind}`, { amount: money, designation })}
      payLabel={kind === "monthly" ? t("payment.giveMonthly", { amount: money }) : t("payment.give", { amount: money })}
      startUrl="/api/give/start"
      body={request}
      stripeKey={data.payments.stripeKey}
      billing={{ name: `${draft.firstName} ${draft.lastName}`, email: draft.email }}
      extra={paypal ? (finish) => <PayPalGift clientId={paypal} request={request} onPaid={finish} /> : undefined}
    />
  );
}
