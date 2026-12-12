import { describe, expect, it } from "vitest";
import { summarizeCspReports } from "./csp-report";

describe("summarizeCspReports", () => {
  it("reads the older csp-report format, keeping only origins and paths", () => {
    const body = {
      "csp-report": {
        "document-uri": "https://thesourceofhope.org/events?email=someone%40example.org",
        "violated-directive": "script-src-elem",
        "effective-directive": "script-src-elem",
        "blocked-uri": "https://evil.example/x.js?token=secret",
        "script-sample": "alert(document.cookie)",
      },
    };
    expect(summarizeCspReports(body)).toEqual([{ directive: "script-src-elem", blocked: "https://evil.example", page: "/events" }]);
  });

  it("reads Reporting API batches and skips other report types", () => {
    const body = [
      { type: "csp-violation", body: { documentURL: "https://thesourceofhope.org/", effectiveDirective: "frame-src", blockedURL: "https://www.example.com/embed" } },
      { type: "deprecation", body: { id: "x" } },
      { type: "csp-violation", body: { documentURL: "https://thesourceofhope.org/give", effectiveDirective: "script-src", blockedURL: "inline" } },
    ];
    expect(summarizeCspReports(body)).toEqual([
      { directive: "frame-src", blocked: "https://www.example.com", page: "/" },
      { directive: "script-src", blocked: "inline", page: "/give" },
    ]);
  });

  it("ignores anything else", () => {
    expect(summarizeCspReports(null)).toEqual([]);
    expect(summarizeCspReports({ hello: "world" })).toEqual([]);
    expect(summarizeCspReports([{ type: "csp-violation", body: {} }])).toEqual([]);
  });
});
