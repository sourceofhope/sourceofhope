import { describe, expect, it } from "vitest";
import { checkInCode, checkInUrl, readCheckInCode } from "./checkin-code";

const PARTY = "0f8c2a9e-1b2c-4d3e-8f90-123456789abc";

describe("party check-in codes", () => {
  it("round-trips, and the URL keeps the code out of the path", () => {
    const code = checkInCode(PARTY, "secret-a");
    expect(code).toMatch(/^[0-9a-f-]{36}\.[A-Za-z0-9_-]{22}$/);
    expect(readCheckInCode(code, "secret-a")).toBe(PARTY);
    expect(checkInUrl("https://thesourceofhope.org/", code)).toBe(`https://thesourceofhope.org/staff/scan#c=${code}`);
  });

  it("refuses forged, altered or malformed codes", () => {
    const code = checkInCode(PARTY, "secret-a");
    expect(readCheckInCode(code, "secret-b")).toBeNull();
    expect(readCheckInCode(`0f8c2a9e-1b2c-4d3e-8f90-123456789abd.${code.split(".")[1]}`, "secret-a")).toBeNull();
    expect(readCheckInCode(`${PARTY}.short`, "secret-a")).toBeNull();
    expect(readCheckInCode(`${code}.more`, "secret-a")).toBeNull();
    expect(readCheckInCode("not a code", "secret-a")).toBeNull();
  });
});
