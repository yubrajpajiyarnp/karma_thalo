/** RFC 4180 CSV. Cells that start with = + - @ are prefixed with ' so spreadsheets don't run them as formulas. */
export function toCsv(rows: (string | number | null | undefined | Date)[][]) {
  const cell = (v: string | number | null | undefined | Date) => {
    if (v === null || v === undefined) return "";
    let s = v instanceof Date ? v.toISOString() : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
