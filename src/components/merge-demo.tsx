"use client";
import { useState } from "react";

/** Pick a spreadsheet row and see its bib. Each picture was drawn by the merge engine. */
export function MergeDemo({ rows }: { rows: { number: string; name: string; svg: string; note?: string }[] }) {
  const [i, setI] = useState(2);
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.15fr]">
      <div className="overflow-hidden rounded-lg bg-sheet">
        <table className="w-full"><caption className="sr-only">Entry list</caption>
          <thead><tr className="bg-ok text-left text-white"><th className="px-4 py-2.5 font-bold">Number</th><th className="px-4 py-2.5 font-bold">Name</th></tr></thead>
          <tbody>{rows.map((r, n) => (
            <tr key={r.number} onClick={() => setI(n)} className={`cursor-pointer border-b border-line last:border-0 ${n === i ? "bg-accent text-white" : "hover:bg-stock"}`}>
              <td className="px-4 py-3">{r.number}</td>
              <td className="px-4 py-3"><button type="button" aria-pressed={n === i} className="text-left font-bold focus-visible:outline-current">{r.name}</button></td>
            </tr>))}</tbody>
        </table>
      </div>
      <div><div className="relative aspect-[210/180]">{rows.map((r, n) => <div key={r.number} role="img" aria-hidden={n !== i} aria-label={`Race number ${r.number}, ${r.name}`} className="art absolute inset-0 drop-shadow-[0_14px_16px_rgb(20_23_26/0.22)] transition-[transform,opacity] duration-500 ease-out" style={n === i ? {} : { transform: `translateY(${n < i ? -7 : 7}%) rotate(${n < i ? -2 : 2}deg)`, opacity: 0 }} dangerouslySetInnerHTML={{ __html: r.svg }} />)}</div>
        <p className="mt-2 min-h-6 text-soft" aria-live="polite">{rows[i].note}</p></div>
    </div>
  );
}
