"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { Dialog } from "@/components/ui/dialog";
import { trackEvent } from "@/lib/analytics";
import { captureFirstTouch } from "@/lib/attribution";
import { closeHub, completeHub, hubDepth, pushHub, replaceHub, restoreScrollAfterReload, takeOpener } from "@/lib/hub-history";
import { hubSearch, parseHub, type HubState } from "@/lib/hub-url";
import { EventDetails } from "./event-details";
import { HelpFlow } from "./help-flow";
import { HubContext, type HubApi } from "./hub-context";
import { HUB_BOOT_ATTRIBUTE } from "./hub-boot";
import { HubLoading, HubSheet } from "./hub-frame";
import { VolunteerFlow } from "./volunteer-flow";

/*
 * The Action Hub (spec §9, ADR-0002): one overlay for every action, opened
 * by query parameters on any page. The URL is the state; this component
 * reads it, keeps it canonical, and renders the matching flow in the
 * takeover dialog. Rendered in the browser only: without JavaScript, Hub
 * links resolve to the page itself (spec §9.3).
 */

const subscribeNever = () => () => {};

// Give carries the payment code (Stripe, PayPal); load it only when Give opens.
const GiveFlow = lazy(() => import("./give/give-flow").then((m) => ({ default: m.GiveFlow })));

function Loading() {
  return (
    <HubSheet>
      <HubLoading />
    </HubSheet>
  );
}

/** Where the person is in the Hub, for analytics and close rules. */
function describe(state: HubState): { door: string; type?: string; step: string; landing: boolean } {
  switch (state.action) {
    case "event":
      return { door: "event", step: "details", landing: true };
    case "help":
      return { door: "help", step: state.service ? "service" : state.event ? "event" : state.need && state.need !== "other" ? "results" : "need", landing: !state.need && !state.service && !state.event };
    case "volunteer":
      return { door: "volunteer", step: state.step ?? (state.event ? "shift" : "event"), landing: !state.step && !state.event };
    case "give":
      return { door: "give", type: state.type, step: state.step ?? "type", landing: !state.step };
  }
}

function HubRouter({ state }: { state: HubState }) {
  switch (state.action) {
    case "event":
      return <EventDetails key={state.event} slug={state.event} view={state.view} />;
    case "help":
      return <HelpFlow need={state.need} service={state.service} event={state.event} />;
    case "volunteer":
      return <VolunteerFlow event={state.event} step={state.step} />;
    case "give":
      return (
        <Suspense fallback={<Loading />}>
          <GiveFlow state={state} />
        </Suspense>
      );
  }
}

function HubController() {
  const searchParams = useSearchParams();
  const locale = useLocale();
  const state = useMemo(() => parseHub(searchParams), [searchParams]);
  // Keep the last state so the content stays put while the dialog animates closed.
  const [shown, setShown] = useState(state);
  if (state && state !== shown) setShown(state);
  const [busy, setBusy] = useState(false);
  // Opened by a URL (a link from outside, a QR code, a reload) rather than a click here.
  const [openedByUrl] = useState(() => state !== null && hubDepth() === 0);

  // Keep the URL canonical: invalid values dropped, Hub params in order (02 §3).
  const search = searchParams.toString();
  useEffect(() => {
    if (state && hubSearch(state, search) !== `?${search}`) replaceHub(state);
  }, [state, search]);

  useEffect(() => {
    captureFirstTouch();
    restoreScrollAfterReload();
  }, []);

  // Analytics: opens and steps; no personal data (spec §13).
  const where = state ? describe(state) : null;
  const key = where ? `${where.door}:${where.type ?? ""}:${where.step}` : null;
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    if (key === lastKey.current) return;
    const wasOpen = lastKey.current !== null;
    lastKey.current = key;
    if (!where) return;
    if (!wasOpen) trackEvent({ name: "hub_open", props: { door: where.door, type: where.type, via: openedByUrl ? "url" : "link" } });
    else trackEvent({ name: "hub_step", props: { door: where.door, type: where.type, step: where.step } });
  }, [key, where, openedByUrl]);

  // Focus (spec §9.3): on open and on every new step, the step's title, once
  // it has rendered (a step may load its code or data first). Never pulled
  // away from a field someone is typing in.
  const focusKey = state ? hubSearch(state) : null;
  useEffect(() => {
    if (!focusKey) return;
    let frame = 0;
    const started = performance.now();
    const tryFocus = () => {
      const title = document.getElementById("hub-title");
      const active = document.activeElement;
      const typing = active instanceof HTMLElement && active.closest('[role="dialog"]') && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
      if (title && !typing) {
        if (active !== title) title.focus();
        return;
      }
      if (!typing && performance.now() - started < 5000) frame = requestAnimationFrame(tryFocus);
    };
    frame = requestAnimationFrame(tryFocus);
    return () => cancelAnimationFrame(frame);
  }, [focusKey]);

  const api = useMemo<HubApi | null>(() => {
    if (!shown) return null;
    return {
      state: shown,
      lang: locale.startsWith("es") ? "es" : "en",
      push: pushHub,
      replace: replaceHub,
      complete: async (next) => {
        await completeHub(next);
        const done = describe(next);
        trackEvent({ name: "hub_complete", props: { door: done.door, type: done.type } });
      },
      back: (parent) => {
        if (hubDepth() > 1) window.history.back();
        else replaceHub(parent);
      },
      close: () => void closeHub(),
      setBusy,
    };
  }, [shown, locale]);

  const close = useCallback(() => {
    if (where) trackEvent({ name: "hub_close", props: { door: where.door, step: where.step } });
    void closeHub();
  }, [where]);

  return (
    <Dialog
      bare
      layout="takeover"
      open={state !== null}
      dismissible={!busy}
      closeOnOutsidePress={where?.landing ?? false}
      initialFocus="#hub-title"
      finalFocus={() => takeOpener() ?? document.getElementById("main")}
      onOpenChange={(open, reason) => {
        if (open) return;
        // Android's back gesture: one step back, like the browser's Back.
        if (reason === "back") window.history.back();
        else close();
      }}
    >
      {api && shown ? (
        <HubContext.Provider value={api}>
          <HubRouter state={shown} />
        </HubContext.Provider>
      ) : null}
    </Dialog>
  );
}

export function ActionHub() {
  const mounted = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  // The boot frame (hub-boot.tsx) gives way once the dialog has painted.
  useEffect(() => {
    if (!mounted) return;
    const timer = window.setTimeout(() => document.documentElement.removeAttribute(HUB_BOOT_ATTRIBUTE), 150);
    return () => window.clearTimeout(timer);
  }, [mounted]);
  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <HubController />
    </Suspense>
  );
}
