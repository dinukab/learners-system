type Cell = string | number | null | undefined;

function escape(value: Cell): string {
  if (value == null) return "";
  const text = String(value);
  // Stop spreadsheet formula injection from learner-entered text.
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Downloads rows as a CSV file Excel opens correctly (UTF-8 with BOM, so Sinhala text works). */
export function downloadCsv(filename: string, headers: string[], rows: Cell[][]) {
  const csv = [headers, ...rows].map((r) => r.map(escape).join(",")).join("\r\n");
  const blob = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cents as a plain number for spreadsheets: 4500050 → 45000.50 */
export const rupees = (cents: number) => (cents / 100).toFixed(2);
