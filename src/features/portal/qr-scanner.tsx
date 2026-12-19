"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import jsQR from "jsqr";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/link";

type Detector = {
  detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
};
type Result =
  | { kind: "portal"; path: string }
  | { kind: "link"; url: string }
  | { kind: "text"; text: string };

/** What a scanned code is: a Staff Portal page here (opened in place), another link, or plain text. */
export function readCode(raw: string, origin: string): Result {
  try {
    const url = new URL(raw);
    if (url.origin === origin && url.pathname.startsWith("/staff"))
      return {
        kind: "portal",
        path: `${url.pathname}${url.search}${url.hash}`,
      };
    if (url.protocol === "https:" || url.protocol === "http:")
      return { kind: "link", url: url.toString() };
  } catch {
    // Not a URL.
  }
  return { kind: "text", text: raw };
}

/**
 * QrScanner (design review 2026-12-12): the Toolbox's camera scanner. It
 * uses the browser's own barcode detector where there is one, else reads
 * frames with jsQR. A Staff Portal code (a party's check-in code) opens
 * straight away; anything else is shown so staff decide. The camera stops
 * as soon as a code is read, or when the page is left.
 */
export function QrScanner() {
  const t = useTranslations("Staff.toolbox.scanner");
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const frame = useRef(0);
  const [state, setState] = useState<
    "idle" | "scanning" | "denied" | "unsupported"
  >("idle");
  const [result, setResult] = useState<Result | null>(null);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const found = useCallback(
    (raw: string) => {
      stop();
      const read = readCode(raw, window.location.origin);
      if (read.kind === "portal") {
        router.push(read.path);
        return;
      }
      setResult(read);
      setState("idle");
    },
    [router, stop],
  );

  const start = async () => {
    setResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
    } catch {
      setState("denied");
      return;
    }
    const el = video.current!;
    el.srcObject = stream.current;
    await el.play();
    setState("scanning");

    const Native = (
      window as unknown as {
        BarcodeDetector?: new (o: { formats: string[] }) => Detector;
      }
    ).BarcodeDetector;
    const detector = Native ? new Native({ formats: ["qr_code"] }) : null;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    const tick = async () => {
      if (!stream.current) return;
      if (el.readyState >= el.HAVE_ENOUGH_DATA) {
        if (detector) {
          const codes = await detector.detect(el).catch(() => []);
          if (codes[0]?.rawValue) return found(codes[0].rawValue);
        } else if (context) {
          canvas.width = el.videoWidth;
          canvas.height = el.videoHeight;
          context.drawImage(el, 0, 0);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, {
            inversionAttempts: "dontInvert",
          });
          if (code?.data) return found(code.data);
        }
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-surface-inverse">
        <video
          ref={video}
          muted
          playsInline
          aria-label={t("camera")}
          className={state === "scanning" ? "size-full object-cover" : "hidden"}
        />
        {state === "scanning" ? (
          <span
            aria-hidden="true"
            className="absolute inset-1/6 rounded-lg border-4 border-on-inverse/80"
          />
        ) : null}
        {state !== "scanning" ? (
          <p className="absolute inset-0 m-0 grid place-items-center p-6 text-center text-on-inverse-muted">
            {t("idle")}
          </p>
        ) : null}
      </div>
      <p className="m-0 text-ink-soft" aria-live="polite">
        {state === "scanning" ? t("scanning") : ""}
      </p>
      {state === "denied" ? <Alert tone="warning">{t("denied")}</Alert> : null}
      {state === "unsupported" ? (
        <Alert tone="warning">{t("unsupported")}</Alert>
      ) : null}
      {result ? (
        <Alert tone="info" title={t("found")}>
          {result.kind === "link" ? (
            <ExternalLink href={result.url as `https://${string}`} newTab>
              {result.url}
            </ExternalLink>
          ) : result.kind === "text" ? (
            <span className="wrap-anywhere">{result.text}</span>
          ) : null}
        </Alert>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {state === "scanning" ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              stop();
              setState("idle");
            }}
          >
            {t("stop")}
          </Button>
        ) : (
          <Button type="button" onClick={start}>
            {result ? t("again") : t("start")}
          </Button>
        )}
      </div>
    </div>
  );
}
