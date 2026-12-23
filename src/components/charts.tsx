"use client";
import { useState } from "react";

const HUE = "#0077ad"; // one series, one hue: magenta stays reserved for actions

/** Weekly columns with a value on hover, focus or tap. The page also has the table. */
export function WeekColumns({ data }: { data: { label: string; value: number; text: string; sub: string }[] }) {
  const [at, setAt] = useState<number | null>(null), top = Math.max(1, ...data.map((d) => d.value)), mag = 10 ** Math.floor(Math.log10(top)), nice = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((v) => v >= top)!, shown = at ?? data.length - 1;
  // Drawn once for wide screens and once for phones, so the labels stay readable at both sizes.
  const plot = (W: number, H: number, labels: number, className: string) => { const L = 52, B = 26, every = Math.ceil(data.length / labels), w = (W - L) / data.length, y = (v: number) => H - B - (v / nice) * (H - B - 10), bar = Math.min(24, w - 2);
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={`w-full ${className}`} role="group" aria-label="Revenue by week" onPointerLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((f) => <g key={f}><path d={`M${L} ${y(nice * f)}H${W}`} stroke={f ? "#dfe4e6" : "#87929a"} /><text x={L - 8} y={y(nice * f) + 4} textAnchor="end" fontSize="12" fill="#4d575e">£{(nice * f / 100).toLocaleString("en-GB")}</text></g>)}
        {data.map((d, i) => { const x = L + i * w + (w - bar) / 2, t = y(d.value), h = H - B - t, r = Math.min(4, h); return <g key={d.label} tabIndex={0} role="img" aria-label={`Week of ${d.label}: ${d.text}, ${d.sub}`} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}><rect x={L + i * w} width={w} height={H - B} fill="transparent" />{h > 0 && <path d={`M${x} ${H - B}V${t + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${H - B}Z`} fill={HUE} opacity={at === null || at === i ? 1 : 0.4} />}{i % every === 0 && <text x={L + i * w + w / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="#4d575e">{d.label}</text>}</g>; })}
      </svg>
    ); };
  return <div><p className="mb-2" aria-live="polite"><b className="font-head text-2xl">{data[shown].text}</b> <span className="text-soft">week of {data[shown].label}, {data[shown].sub}</span></p>{plot(720, 240, 7, "max-sm:hidden")}{plot(300, 190, 4, "sm:hidden")}</div>;
}
export const Bar = ({ pct }: { pct: number }) => <span className="block h-3 rounded-r-[4px]" style={{ width: `${Math.max(pct, pct ? 1 : 0)}%`, background: HUE }} />;
