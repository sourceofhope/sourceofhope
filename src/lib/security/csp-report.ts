/*
 * CSP violation reports, in either format browsers send: the older
 * `application/csp-report` ({"csp-report": {...}}) or the Reporting API
 * (an array of {type: "csp-violation", body: {...}}). Reduced to what's
 * safe to log: the directive, the blocked origin (or keyword such as
 * "inline"), and the page's path.
 */

export type CspReportSummary = { directive: string; blocked: string; page: string };

const text = (value: unknown) => (typeof value === "string" ? value : "");

function origin(value: string): string {
  if (!value) return "";
  try {
    return new URL(value).origin;
  } catch {
    // "inline", "eval", "data", "blob", …
    return value.slice(0, 32);
  }
}

function path(value: string): string {
  try {
    return new URL(value).pathname.slice(0, 200);
  } catch {
    return "";
  }
}

function summarize(report: Record<string, unknown>): CspReportSummary | null {
  const directive = text(report["effective-directive"] ?? report.effectiveDirective ?? report["violated-directive"]);
  if (!directive) return null;
  return {
    directive: directive.slice(0, 40),
    blocked: origin(text(report["blocked-uri"] ?? report.blockedURL)),
    page: path(text(report["document-uri"] ?? report.documentURL)),
  };
}

export function summarizeCspReports(body: unknown): CspReportSummary[] {
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (isObject(body) && isObject(body["csp-report"])) {
    const one = summarize(body["csp-report"]);
    return one ? [one] : [];
  }
  if (Array.isArray(body)) {
    return body.flatMap((entry) => (isObject(entry) && entry.type === "csp-violation" && isObject(entry.body) ? [summarize(entry.body)].filter((r): r is CspReportSummary => r !== null) : []));
  }
  return [];
}
