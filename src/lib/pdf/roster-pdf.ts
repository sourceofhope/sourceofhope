import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";

/*
 * The printed roster as a PDF (slice 6.7, spec §15): name, shift, agreement
 * and a check-in box per person; contact only when the caller passes it
 * (volunteers.contact). Pure: the caller supplies the words, already
 * translated, and the font files, so this runs anywhere, tests included.
 * Noto Sans covers Latin, Vietnamese, Greek and Cyrillic names.
 */

export type RosterPdfRow = {
  name: string;
  /** "Minor", "With Ana Diaz", an unfinished status: small text under the name. */
  note: string | null;
  shifts: string;
  agreement: string;
  /** Email and phone, only with volunteers.contact. */
  contact?: string;
};

export type RosterPdfInput = {
  title: string;
  /** Date, time and place, one line. */
  subtitle: string;
  /** "Printed Dec 9, 2026 · 23 people". */
  meta: string;
  columns: { checkIn: string; name: string; shifts: string; agreement: string; contact: string };
  /** "Page {n} of {total}". */
  page: (n: number, total: number) => string;
  rows: RosterPdfRow[];
  withContact: boolean;
};

export type RosterPdfFonts = { regular: Uint8Array; bold: Uint8Array };

const PAGE = { width: 612, height: 792 }; // US Letter, portrait
const MARGIN = 40;
const ROW = 30;
const INK = rgb(0.043, 0.063, 0.149);
const SOFT = rgb(0.36, 0.39, 0.47);
const LINE = rgb(0.85, 0.86, 0.9);

/** Shorten text to fit a width, ending in an ellipsis. */
export function fit(text: string, font: PDFFont, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let end = text.length;
  while (end > 0 && font.widthOfTextAtSize(`${text.slice(0, end)}…`, size) > width) end--;
  return end > 0 ? `${text.slice(0, end)}…` : "";
}

export async function rosterPdf(input: RosterPdfInput, fonts: RosterPdfFonts): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(input.title);
  doc.setProducer("The Source of Hope");
  doc.setCreator("The Source of Hope staff portal");
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });

  // Column x positions and widths, across the printable width.
  const usable = PAGE.width - 2 * MARGIN;
  const box = 28;
  const widths = input.withContact
    ? { name: usable * 0.3, shifts: usable * 0.2, agreement: usable * 0.16, contact: usable - box - usable * 0.66 }
    : { name: usable * 0.42, shifts: usable * 0.28, agreement: usable - box - usable * 0.7, contact: 0 };
  const x = { box: MARGIN, name: MARGIN + box, shifts: MARGIN + box + widths.name, agreement: MARGIN + box + widths.name + widths.shifts, contact: MARGIN + box + widths.name + widths.shifts + widths.agreement };

  const pages: PDFPage[] = [];
  let page: PDFPage = doc.addPage([PAGE.width, PAGE.height]);
  let y = 0;

  const header = (first: boolean) => {
    pages.push(page);
    y = PAGE.height - MARGIN;
    if (first) {
      page.drawText(fit(input.title, bold, 18, usable), { x: MARGIN, y: y - 18, size: 18, font: bold, color: INK });
      y -= 26;
      page.drawText(fit(input.subtitle, regular, 10, usable), { x: MARGIN, y: y - 10, size: 10, font: regular, color: SOFT });
      y -= 16;
      page.drawText(fit(input.meta, regular, 10, usable), { x: MARGIN, y: y - 10, size: 10, font: regular, color: SOFT });
      y -= 24;
    } else {
      page.drawText(fit(input.title, bold, 11, usable), { x: MARGIN, y: y - 11, size: 11, font: bold, color: INK });
      y -= 22;
    }
    const heads: [string, number, number][] = [
      [input.columns.checkIn, x.box, box],
      [input.columns.name, x.name, widths.name],
      [input.columns.shifts, x.shifts, widths.shifts],
      [input.columns.agreement, x.agreement, widths.agreement],
    ];
    if (input.withContact) heads.push([input.columns.contact, x.contact, widths.contact]);
    for (const [label, at, width] of heads) page.drawText(fit(label, bold, 8, width - 4), { x: at, y: y - 8, size: 8, font: bold, color: SOFT });
    y -= 12;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.width - MARGIN, y }, thickness: 0.75, color: INK });
  };

  header(true);
  for (const row of input.rows) {
    if (y - ROW < MARGIN + 16) {
      page = doc.addPage([PAGE.width, PAGE.height]);
      header(false);
    }
    const top = y;
    // The check-in box.
    page.drawRectangle({ x: x.box + 2, y: top - 20, width: 12, height: 12, borderColor: INK, borderWidth: 1 });
    page.drawText(fit(row.name, bold, 10, widths.name - 6), { x: x.name, y: top - 14, size: 10, font: bold, color: INK });
    if (row.note) page.drawText(fit(row.note, regular, 7.5, widths.name - 6), { x: x.name, y: top - 24, size: 7.5, font: regular, color: SOFT });
    page.drawText(fit(row.shifts, regular, 9, widths.shifts - 6), { x: x.shifts, y: top - 14, size: 9, font: regular, color: INK });
    page.drawText(fit(row.agreement, regular, 9, widths.agreement - 6), { x: x.agreement, y: top - 14, size: 9, font: regular, color: INK });
    if (input.withContact && row.contact) {
      const [first, second] = row.contact.split("\n");
      page.drawText(fit(first ?? "", regular, 8, widths.contact - 2), { x: x.contact, y: top - 13, size: 8, font: regular, color: INK });
      if (second) page.drawText(fit(second, regular, 8, widths.contact - 2), { x: x.contact, y: top - 23, size: 8, font: regular, color: INK });
    }
    y -= ROW;
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.width - MARGIN, y }, thickness: 0.5, color: LINE });
  }

  pages.forEach((p, i) => {
    const label = input.page(i + 1, pages.length);
    p.drawText(label, { x: PAGE.width - MARGIN - regular.widthOfTextAtSize(label, 8), y: MARGIN - 16, size: 8, font: regular, color: SOFT });
  });

  return doc.save();
}
