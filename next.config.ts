import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { assertEnv } from "./src/lib/env";
import { publicCsp, REPORTING_ENDPOINTS } from "./src/lib/security/csp";

// Fail a deployed build early when configuration is missing (02 §10).
assertEnv();

// Wires src/i18n/request.ts into every server render (ADR-0004).
const withNextIntl = createNextIntlPlugin();

// Security headers on every response. The CSP (src/lib/security/csp.ts) is
// set here for the public site and in the proxy, with a nonce, for /staff.
const securityHeaders = [
  { key: "Reporting-Endpoints", value: REPORTING_ENDPOINTS },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      // The camera only for our own pages: the Staff Portal's QR scanner (design review 2026-12-12).
      'camera=(self), microphone=(), geolocation=(), payment=(self "https://js.stripe.com" "https://www.paypal.com")',
  },
  {
    // No includeSubDomains: some older subdomains may still be served over
    // plain HTTP and would become unreachable.
    key: "Strict-Transport-Security",
    value: "max-age=63072000",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Roster PDFs embed Noto Sans, read from disk by src/lib/volunteer/exports.ts.
  outputFileTracingIncludes: {
    "/staff/**/*": ["src/lib/pdf/fonts/*.ttf"],
  },
  // Forwarding browser console output into .next/dev/logs makes the dev
  // file watcher rebuild and reload the page on every log line (a reload
  // loop in `next dev`). Errors still appear in the browser console.
  logging: { browserToTerminal: false },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.sanity.io",
      },
      {
        // YouTubeEmbed's click-to-load thumbnails.
        protocol: "https",
        hostname: "i.ytimg.com",
        pathname: "/vi/**",
      },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Everything but the Staff Portal, which the proxy covers.
      { source: "/:path((?!staff(?:/|$)).*)", headers: [{ key: "Content-Security-Policy", value: publicCsp({ dev: process.env.NODE_ENV === "development" }) }] },
    ];
  },
  async redirects() {
    // Spec §8.5: permanent (308); Next keeps the incoming query string, so UTMs survive.
    // Retired giving pages open the matching Give door of the Hub on the homepage.
    const prefixes = ["", "/:prefix(es|pseudo)"];
    const to = (prefix: string, path: string) => (prefix ? `/:prefix${path === "/" ? "" : path}` : path);
    const pairs: [string, string][] = [
      ["/donate", "/?action=give&type=once"],
      ["/members", "/?action=give&type=monthly"],
      ["/sponsor", "/?action=give&type=business"],
      ["/planned-giving", "/?action=give&type=planned"],
      ["/giving", "/?action=give&type=planned"],
      ["/connect", "/contact"],
      ["/media/press", "/media#press"],
      ["/media/podcast", "/media#podcast"],
      ["/awards", "/media/awards"],
      // Partners and sponsors are back on the Store page (design review 2026-12-05).
      ["/about/partners", "/store#partners"],
    ];
    return [
      ...pairs.flatMap(([source, destination]) =>
        prefixes.map((prefix) => {
          const [path, rest = ""] = destination.split(/(?=[?#])/);
          return { source: `${prefix}${source}`, destination: `${to(prefix, path)}${rest}` || "/", permanent: true };
        }),
      ),
      // Serve was renamed to Programs.
      { source: "/serve/:path*", destination: "/programs/:path*", permanent: true },
    ];
  },
};

export default withNextIntl(nextConfig);
