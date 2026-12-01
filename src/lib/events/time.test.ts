import { describe, expect, it } from "vitest";
import { utcToZoned, zonedToUtc } from "./time";

describe("zonedToUtc", () => {
  it("converts Central standard time (UTC-6)", () => {
    expect(zonedToUtc("2026-12-25", "09:00")).toBe("2026-12-25T15:00:00.000Z");
  });

  it("converts Central daylight time (UTC-5)", () => {
    expect(zonedToUtc("2026-07-04", "18:30")).toBe("2026-07-04T23:30:00.000Z");
  });

  it("is right on both sides of the spring and fall changes", () => {
    // 2027-03-14: clocks jump from 2:00 to 3:00.
    expect(zonedToUtc("2027-03-14", "01:30")).toBe("2027-03-14T07:30:00.000Z");
    expect(zonedToUtc("2027-03-14", "03:30")).toBe("2027-03-14T08:30:00.000Z");
    // 2026-11-01: clocks fall back from 2:00 to 1:00.
    expect(zonedToUtc("2026-11-01", "00:30")).toBe("2026-11-01T05:30:00.000Z");
    expect(zonedToUtc("2026-11-01", "03:00")).toBe("2026-11-01T09:00:00.000Z");
  });
});

describe("utcToZoned", () => {
  it("round-trips with zonedToUtc", () => {
    for (const [date, time] of [
      ["2026-12-25", "09:00"],
      ["2026-07-04", "18:30"],
      ["2027-01-01", "00:00"],
      ["2026-12-31", "23:45"],
    ]) {
      expect(utcToZoned(zonedToUtc(date, time))).toEqual({ date, time });
    }
  });
});
