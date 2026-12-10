import { describe, expect, it } from "vitest";
import { csvCell, summaryCsv, tableCsv } from "./summary-csv";

describe("csvCell", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("Diaz, Rosa")).toBe('"Diaz, Rosa"');
    expect(csvCell('Rosa "Ro" Diaz')).toBe('"Rosa ""Ro"" Diaz"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
  });

  it("never lets a cell run as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@SUM")).toBe("'@SUM");
  });

  it("writes empty cells for missing values and numbers as they are", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(12)).toBe("12");
  });
});

describe("summaryCsv", () => {
  it("puts totals first, then the people, with a BOM and CRLF line ends", () => {
    const csv = summaryCsv({ totals: [["Checked in", 2]], headings: ["Name", "Status"], rows: [["Ana Día", "Checked in"]] });
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv.slice(1).split("\r\n")).toEqual(["Checked in,2", "", "Name,Status", "Ana Día,Checked in", ""]);
  });
});

describe("tableCsv", () => {
  it("writes headings and rows with a BOM and CRLF, defusing formulas", () => {
    expect(tableCsv(["Campaign", "Received"], [["=spring", 12.5], ["a,b", null]])).toBe('﻿Campaign,Received\r\n\'=spring,12.5\r\n"a,b",\r\n');
  });
});
