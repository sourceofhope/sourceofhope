import { describe, expect, it } from "vitest";
import { arrangeTeam, cohortTerm, isFormerTitle, type ArrangeableGroup, type ArrangeableMember } from "./team";

const now = new Date("2026-12-01T12:00:00Z");
const member = (name: string, title: string | null = null, current?: boolean | null): ArrangeableMember => ({ name, title, current });
const group = (name: string, members: ArrangeableMember[]): ArrangeableGroup<ArrangeableMember> => ({ slug: name.toLowerCase().replace(/\s+/g, "-"), name, description: null, members });

// What the production dataset holds today.
const today = [
  group("EPP Spring 2025", [member("A"), member("B")]),
  group("Chief of Staff", [member("Former Chief", "Chief of Staff 2017-2023")]),
  group("EPP Summer 2026", [member("C"), member("D")]),
  group("Director Board", [member("E", "Chief Encouragement Officer")]),
  group("Intern Summer 2026", [member("F", "Marketing")]),
  group("EPP Fall 2024", [member("G")]),
  group("Executive Board", []),
];

describe("arrangeTeam", () => {
  it("orders leadership first (Executive, Directors, Staff), then the cohort", () => {
    const withExec = [...today.slice(0, 6), group("Executive Board", [member("Founder")]), group("Staff", [member("H", "Program Coordinator")])];
    expect(arrangeTeam(withExec, now).map((g) => g.name)).toEqual(["Executive Board", "Director Board", "Staff", "EPP Summer 2026", "Intern Summer 2026"]);
  });

  it("shows only the newest cohort and hides former roles until the switch is used", () => {
    const shown = arrangeTeam(today, now);
    expect(shown.map((g) => g.name)).toEqual(["Director Board", "EPP Summer 2026", "Intern Summer 2026"]);
    expect(shown.flatMap((g) => g.members.map((m) => m.name))).not.toContain("Former Chief");
  });

  it("follows the Sanity switch once anyone uses it", () => {
    const switched = [group("Staff", [member("Kept", null, true), member("Gone", null, false)]), group("EPP Spring 2025", [member("Alum", null, true)])];
    expect(arrangeTeam(switched, now).map((g) => [g.name, g.members.map((m) => m.name)])).toEqual([
      ["Staff", ["Kept"]],
      ["EPP Spring 2025", ["Alum"]],
    ]);
  });

  it("folds a Chief of Staff group into Staff", () => {
    const shown = arrangeTeam([group("Chief of Staff", [member("Current Chief", "Chief of Staff")]), group("Staff", [member("H")])], now);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ name: "Staff", slug: "staff" });
    expect(shown[0].members.map((m) => m.name)).toEqual(["Current Chief", "H"]);
  });
});

describe("helpers", () => {
  it("orders cohort terms by year and season", () => {
    expect(cohortTerm("EPP Summer 2026")! > cohortTerm("EPP Spring 2026")!).toBe(true);
    expect(cohortTerm("EPP Spring 2026")! > cohortTerm("EPP Fall 2025")!).toBe(true);
    expect(cohortTerm("Director Board")).toBeNull();
  });

  it("spots a title for a role that ended", () => {
    expect(isFormerTitle("Chief of Staff 2017-2023", now)).toBe(true);
    expect(isFormerTitle("Coordinator 2024–2026", now)).toBe(false);
    expect(isFormerTitle("Chief Encouragement Officer", now)).toBe(false);
  });
});
