/*
 * The closeout summary as CSV (slice 6.7): totals, then one line per person.
 * Pure; the caller passes translated headings. Contact columns appear only
 * when the caller has volunteers.contact and passes them.
 */

/**
 * One CSV cell. Quoted when needed; a leading =, +, - or @ (or a tab or
 * carriage return) gets an apostrophe so a spreadsheet never runs it as a
 * formula (CSV injection).
 */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const csvLine = (cells: (string | number | null | undefined)[]) => cells.map(csvCell).join(",");

export type SummaryInput = {
  /** Label and value pairs: "Event", "Checked in", … */
  totals: [string, string | number][];
  headings: string[];
  rows: (string | number | null)[][];
};

/** Totals first, a blank line, then the people. CRLF line ends, as spreadsheets expect. */
export function summaryCsv(input: SummaryInput): string {
  const lines = [...input.totals.map(([label, value]) => csvLine([label, value])), "", csvLine(input.headings), ...input.rows.map(csvLine)];
  // A byte-order mark so Excel reads accents as UTF-8.
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** A plain table: headings, then rows. Same quoting, byte-order mark and line ends. */
export function tableCsv(headings: string[], rows: (string | number | null)[][]): string {
  return `﻿${[csvLine(headings), ...rows.map(csvLine)].join("\r\n")}\r\n`;
}
