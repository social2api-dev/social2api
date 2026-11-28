function csvCell(value) {
  let text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (typeof value !== "number" && /^[\s\uFEFF]*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function resultCsv(columns, rows, label = ({ label }) => label) {
  const headings = columns.map((column) => csvCell(label(column))).join(",");
  const records = rows.map((row) => columns.map(({ key }) => csvCell(row[key])).join(","));
  return "\uFEFF" + [headings, ...records].join("\r\n");
}
