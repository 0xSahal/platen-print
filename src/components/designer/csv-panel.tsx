"use client";
import { useRef, useState } from "react";
import Papa from "papaparse";
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet } from "lucide-react";
import { normaliseKey, type FontMap } from "@/engine/text";
import { preflightMerge, variablesIn } from "@/engine/preflight";
import type { DesignDoc, VariableData } from "@/engine/types";
import { Field, Notice } from "../ui";
import { NumberInput } from "../configurator";

const MAX_ROWS = 500;

/** Names and numbers: upload, paste or number a run, then check every row. */
export function CsvPanel({ doc, fonts, data, onData, index, onIndex, rowCount }: { doc: DesignDoc; fonts: FontMap; data: VariableData | null; onData: (d: VariableData | null) => void; index: number; onIndex: (i: number) => void; rowCount?: number }) {
  const file = useRef<HTMLInputElement>(null), [error, setError] = useState<string | null>(null), [paste, setPaste] = useState(""), [run, setRun] = useState({ from: 1, to: 50 });
  const vars = variablesIn(doc), issues = data ? preflightMerge(doc, data, fonts) : [], errors = issues.filter((i) => i.level === "error");

  function read(text: string) {
    const r = Papa.parse<string[]>(text.replace(/^\ufeff/, "").trim(), { skipEmptyLines: "greedy" }), [head, ...rows] = r.data;
    if (!head || !rows.length) return setError("That list needs a heading row and at least one row below it.");
    if (rows.length > MAX_ROWS) return setError(`That list has ${rows.length} rows. The limit is ${MAX_ROWS} per order, so split it into two.`);
    if (head.length > 20) return setError("That list has more than 20 columns. Keep only the ones you print.");
    setError(null); onIndex(0);
    onData({ columns: head.map((h) => h.trim().slice(0, 60)), rows: rows.map((x) => head.map((_, i) => (x[i] ?? "").trim().slice(0, 200))) });
  }
  function template() {
    const a = document.createElement("a"), sample = Object.fromEntries(vars.map((v) => [v, v.includes("num") ? "101" : "Sample"]));
    a.href = URL.createObjectURL(new Blob([Papa.unparse([sample])], { type: "text/csv" })); a.download = "platen-list.csv"; a.click(); URL.revokeObjectURL(a.href);
  }
  if (!vars.length) return <p className="text-soft">Add a text box containing a placeholder such as <b className="text-ink">{"{{name}}"}</b> or <b className="text-ink">{"{{number}}"}</b>. Then upload a list and each row becomes its own print.</p>;

  return (
    <div className="grid gap-4">
      <p className="text-soft">This design prints {vars.map((v, i) => <span key={v}>{i ? " and " : ""}<b className="text-ink">{`{{${v}}}`}</b></span>)}. Your list needs a column for each{rowCount ? `, and ${rowCount} rows to match the order` : ""}.</p>
      <input ref={file} type="file" accept=".csv,.txt,.tsv,text/csv" className="sr-only" tabIndex={-1} aria-label="Choose a CSV file" onChange={(e) => { const f = e.target.files?.[0]; if (f && f.size > 2_000_000) setError("That file is over 2 MB. A list of names should be far smaller."); else if (f) void f.text().then(read); e.target.value = ""; }} />
      <div className="flex flex-wrap gap-2"><button type="button" className="btn btn-main btn-sm" onClick={() => file.current?.click()}><FileSpreadsheet className="size-4" aria-hidden />{data ? "Replace CSV" : "Upload CSV"}</button><button type="button" className="btn btn-line btn-sm" onClick={template}><Download className="size-4" aria-hidden />Get a blank list</button></div>
      {error && <Notice tone="bad" role="alert">{error}</Notice>}
      {!data && <>
        <details><summary className="font-bold">Paste from a spreadsheet</summary><div className="mt-3 grid gap-2"><Field label="Rows, with headings first">{(p) => <textarea {...p} rows={5} className="field" placeholder={`${vars.join(", ")}\n…`} value={paste} onChange={(e) => setPaste(e.target.value)} />}</Field><button type="button" className="btn btn-line btn-sm w-fit" disabled={!paste.trim()} onClick={() => read(paste)}>Use these rows</button></div></details>
        {vars.length === 1 && <details><summary className="font-bold">Number a run</summary><div className="mt-3 grid grid-cols-[1fr_1fr_auto] items-end gap-2"><Field label="From">{(p) => <NumberInput {...p} value={run.from} onChange={(from) => setRun({ ...run, from })} />}</Field><Field label="To">{(p) => <NumberInput {...p} value={run.to} onChange={(to) => setRun({ ...run, to })} />}</Field><button type="button" className="btn btn-line" disabled={!(run.to >= run.from)} onClick={() => run.to - run.from >= MAX_ROWS ? setError(`The limit is ${MAX_ROWS} per order.`) : read([vars[0], ...Array.from({ length: Math.floor(run.to - run.from) + 1 }, (_, i) => String(run.from + i))].join("\n"))}>Fill</button></div></details>}
      </>}
      {data && <>
        <div className="flex items-center justify-between gap-2 rounded-md bg-stock p-1.5">
          <button type="button" className="btn btn-sm btn-line px-2" aria-label="Previous row" disabled={index <= 0} onClick={() => onIndex(index - 1)}><ChevronLeft className="size-5" /></button>
          <span className="text-center" aria-live="polite"><b>Row {index + 1}</b> of {data.rows.length}</span>
          <button type="button" className="btn btn-sm btn-line px-2" aria-label="Next row" disabled={index >= data.rows.length - 1} onClick={() => onIndex(index + 1)}><ChevronRight className="size-5" /></button>
        </div>
        {errors.length ? <Notice tone="bad"><b>{errors.length === 1 ? "1 problem" : `${errors.length} problems`} to fix</b></Notice> : <Notice tone="ok"><b>All {data.rows.length} rows fit.</b></Notice>}
        {issues.length > 0 && <ul className="grid max-h-52 gap-1 overflow-auto text-sm">{issues.slice(0, 60).map((i, n) => <li key={n}><button type="button" disabled={!i.row} className="w-full rounded-sm px-2 py-1.5 text-left hover:bg-stock" onClick={() => onIndex(i.row - 1)}><b className={i.level === "error" ? "text-bad" : "text-warn"}>{i.row ? `Row ${i.row}` : "List"}</b> {i.message}</button></li>)}</ul>}
        {data.rows[index] && <div className="grid gap-3 border-t border-line pt-4">{data.columns.map((c, k) => vars.includes(normaliseKey(c)) && <Field key={k} label={`${c}, row ${index + 1}`}>{(p) => <input {...p} className="field" value={data.rows[index][k]} onChange={(e) => onData({ ...data, rows: data.rows.map((r, n) => (n === index ? r.map((v, m) => (m === k ? e.target.value.slice(0, 200) : v)) : r)) })} />}</Field>)}</div>}
        <button type="button" className="btn btn-bare btn-sm w-fit" onClick={() => { onData(null); onIndex(0); }}>Remove the list</button>
      </>}
    </div>
  );
}
