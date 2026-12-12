/*
 * Content Security Policy (02 §8.1, slice 8.1). Two policies:
 *
 * - Staff Portal: a fresh nonce per request with 'strict-dynamic', and no
 *   third-party origins. Every /staff page renders per request, so Next
 *   puts the nonce on its own scripts (set in the proxy).
 * - Public site: a host allowlist. Public pages are prerendered for speed,
 *   and a nonce needs every page rendered per request, so inline scripts
 *   (Next's own, the Hub boot script, JSON-LD) are allowed with
 *   'unsafe-inline'; everything else is limited to the hosts below.
 *
 * The GTM container (GTM-P9G4WGS3) holds only GA4 tags, so Google's
 * documented GA4 hosts cover it. A tag that needs another host shows up as
 * a report at /api/csp-report first.
 */

export const CSP_REPORT_PATH = "/api/csp-report";

type Directives = Record<string, string[]>;

const STRIPE = { script: ["https://js.stripe.com", "https://*.js.stripe.com"], frame: ["https://js.stripe.com", "https://*.js.stripe.com", "https://hooks.stripe.com"], connect: ["https://api.stripe.com"] };
const PAYPAL = ["https://*.paypal.com", "https://*.paypalobjects.com"];
const GOOGLE = {
  script: ["https://*.googletagmanager.com"],
  connect: ["https://*.google-analytics.com", "https://analytics.google.com", "https://*.analytics.google.com", "https://*.googletagmanager.com", "https://*.g.doubleclick.net", "https://www.google.com"],
  img: ["https://*.google-analytics.com", "https://*.googletagmanager.com", "https://*.g.doubleclick.net", "https://www.google.com"],
};
// On Vercel, Analytics and Speed Insights load from /_vercel on our own origin; these are their dev and fallback hosts.
const VERCEL = { script: ["https://va.vercel-scripts.com"], connect: ["https://va.vercel-scripts.com", "https://vitals.vercel-insights.com"] };

const always: Directives = {
  "default-src": ["'self'"],
  "base-uri": ["'self'"],
  "object-src": ["'none'"],
  "frame-ancestors": ["'none'"],
  "form-action": ["'self'"],
  "font-src": ["'self'", "data:"],
  // React, Stripe and PayPal set inline styles; styles can't run code.
  "style-src": ["'self'", "'unsafe-inline'"],
};

function serialize(directives: Directives): string {
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .concat(`report-uri ${CSP_REPORT_PATH}`, "report-to csp")
    .join("; ");
}

// React reconstructs server error stacks with eval in development only.
const devEval = (dev: boolean) => (dev ? ["'unsafe-eval'"] : []);

export function publicCsp({ dev = false }: { dev?: boolean } = {}): string {
  return serialize({
    ...always,
    "script-src": ["'self'", "'unsafe-inline'", ...devEval(dev), ...STRIPE.script, ...PAYPAL, ...GOOGLE.script, ...VERCEL.script],
    "connect-src": ["'self'", ...STRIPE.connect, ...PAYPAL, ...GOOGLE.connect, ...VERCEL.connect],
    "img-src": ["'self'", "data:", "blob:", "https://cdn.sanity.io", "https://i.ytimg.com", ...PAYPAL, ...GOOGLE.img],
    "frame-src": [...STRIPE.frame, ...PAYPAL, "https://www.youtube-nocookie.com", "https://www.googletagmanager.com"],
  });
}

export function staffCsp({ nonce, dev = false }: { nonce: string; dev?: boolean }): string {
  return serialize({
    ...always,
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...devEval(dev)],
    "connect-src": ["'self'"],
    // Event images come from Sanity; uploads preview as blobs; two-step QR codes are data URLs.
    "img-src": ["'self'", "data:", "blob:", "https://cdn.sanity.io"],
    "frame-src": ["'self'"],
  });
}

/** 16 random bytes, base64. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** The Reporting API endpoint that `report-to csp` names. */
export const REPORTING_ENDPOINTS = `csp="${CSP_REPORT_PATH}"`;
