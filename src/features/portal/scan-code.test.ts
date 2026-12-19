import { describe, expect, it } from "vitest";
import { readCode } from "./scan-code";

describe("readCode", () => {
  const origin = "https://thesourceofhope.org";

  it("opens Staff Portal codes in place, keeping the fragment", () => {
    expect(readCode(`${origin}/staff/scan#c=abc.def`, origin)).toEqual({ kind: "portal", path: "/staff/scan#c=abc.def" });
  });

  it("shows other links and plain text instead of opening them", () => {
    expect(readCode(`${origin}/events`, origin)).toEqual({ kind: "link", url: `${origin}/events` });
    expect(readCode("https://elsewhere.example/staff/scan#c=x", origin)).toEqual({ kind: "link", url: "https://elsewhere.example/staff/scan#c=x" });
    expect(readCode("javascript:alert(1)", origin)).toEqual({ kind: "text", text: "javascript:alert(1)" });
    expect(readCode("TABLE 4", origin)).toEqual({ kind: "text", text: "TABLE 4" });
  });
});
