import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { fit, rosterPdf, type RosterPdfInput } from "./roster-pdf";

const fonts = {
  regular: readFileSync(join(__dirname, "fonts", "NotoSans-Regular.ttf")),
  bold: readFileSync(join(__dirname, "fonts", "NotoSans-Bold.ttf")),
};

const input = (rows: number, withContact: boolean): RosterPdfInput => ({
  title: "Food packing night",
  subtitle: "Fri, Dec 25 · 5:00 PM · The Source of Hope",
  meta: `Printed Dec 9 · ${rows} people`,
  columns: { checkIn: "In", name: "Name", shifts: "Shifts", agreement: "Agreement", contact: "Contact" },
  page: (n, total) => `Page ${n} of ${total}`,
  rows: Array.from({ length: rows }, (_, i) => ({
    name: `Nguyễn Thị ${i} Ωμέγα Жанна`,
    note: i % 2 ? "Minor" : null,
    shifts: "First shift",
    agreement: "On file",
    ...(withContact ? { contact: `p${i}@example.org\n(469) 555-0100` } : {}),
  })),
  withContact,
});

describe("rosterPdf", () => {
  it("makes a PDF that fits Vietnamese, Greek and Cyrillic names", async () => {
    const bytes = await rosterPdf(input(3, false), fonts);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Food packing night");
  });

  it("runs onto more pages for a long roster", async () => {
    const doc = await PDFDocument.load(await rosterPdf(input(60, true), fonts));
    expect(doc.getPageCount()).toBeGreaterThan(2);
  });
});

describe("fit", () => {
  it("leaves short text alone and ends long text in an ellipsis within the width", async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    expect(fit("Ana", font, 10, 100)).toBe("Ana");
    const long = fit("A very long volunteer name that will not fit", font, 10, 60);
    expect(long.endsWith("…")).toBe(true);
    expect(font.widthOfTextAtSize(long.replace("…", "..."), 10)).toBeLessThanOrEqual(70);
  });
});
