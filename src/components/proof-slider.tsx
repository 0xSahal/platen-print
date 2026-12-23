"use client";
import { useState } from "react";

/** Drag to compare what the customer approves with the file the press receives. */
export function ProofSlider({ proof, print }: { proof: string; print: string }) {
  const [x, setX] = useState(52);
  return (
    <div className="relative select-none">
      <div className="relative aspect-[1.16] w-full overflow-hidden rounded-lg bg-sheet">
        <div className="art absolute inset-0 p-[4%]" role="img" aria-label="The print file, with bleed, crop marks and cut line" dangerouslySetInnerHTML={{ __html: print }} />
        <div className="art absolute inset-0 bg-well p-[4%]" role="img" aria-label="The proof the customer approves" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }} dangerouslySetInnerHTML={{ __html: proof }} />
        <div aria-hidden className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-accent" style={{ left: `${x}%` }}><span className="absolute left-1/2 top-1/2 grid h-14 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-md bg-accent"><svg viewBox="0 0 20 20" className="size-6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"><path d="M7 5 2.5 10 7 15M13 5l4.5 5L13 15" /></svg></span></div>
        <input type="range" min={2} max={98} value={x} onChange={(e) => setX(+e.target.value)} aria-label="Compare the proof with the print file" className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0" />
      </div>
      <div className="mt-3 flex justify-between font-bold"><span>What you approve</span><span>What we print</span></div>
    </div>
  );
}
