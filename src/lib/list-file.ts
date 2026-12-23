import Papa from "papaparse";
import type { VariableData } from "@/engine/types";

/** Reads list files the way spreadsheets really save them: UTF-8, UTF-16, or Excel's older Windows encoding. */
export function decodeList(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

/** Turns list text into rows, or throws an Error whose message is ready to show. */
export function parseList(text: string, maxRows: number): VariableData {
  if (text.startsWith("PK\u0003\u0004")) throw new Error("That is an Excel workbook. In Excel, choose Save As and pick CSV, then upload that file.");
  const r = Papa.parse<string[]>(text.replace(/^\ufeff/, ""), { skipEmptyLines: "greedy" }), [head, ...rows] = r.data;
  if (r.errors.some((e) => e.type === "Quotes")) throw new Error("A quotation mark in that list is never closed. Fix it and try again.");
  if (!head || !rows.length) throw new Error("That list needs a heading row and at least one row below it.");
  if (rows.length > maxRows) throw new Error(`That list has ${rows.length} rows. The limit is ${maxRows} per order, so split it into two.`);
  if (head.length > 20) throw new Error("That list has more than 20 columns. Keep only the ones you print.");
  // An unquoted comma would silently cut "Smith, John" down to "Smith".
  const split = rows.findIndex((x) => x.slice(head.length).some((v) => v.trim()));
  if (split >= 0) throw new Error(`Row ${split + 1} has more values than there are headings. Put quotation marks around any value that contains a comma.`);
  return { columns: head.map((h) => h.trim().slice(0, 60)), rows: rows.map((x) => head.map((_, i) => (x[i] ?? "").trim().slice(0, 200))) };
}
