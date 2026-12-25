import "server-only";

type Cell = string | number;

/** Quotes a value for CSV, and stops a spreadsheet treating it as a formula. */
function cell(value: Cell) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A table to open in Excel. */
export function csvResponse(filename: string, lines: Cell[][]) {
  // The byte-order mark makes Excel read names in Tamil and Hindi correctly.
  const csv = `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" },
  });
}
