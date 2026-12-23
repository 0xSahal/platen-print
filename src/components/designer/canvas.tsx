"use client";
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointer } from "react";
import { clampBox, corners, outline, rectPath, safeEdges, toD, toPolygon, type Pt } from "@/engine/geometry";
import { holePaths, paintBackground, paintElement, paintToSvg, type Piece } from "@/engine/render";
import type { FontMap } from "@/engine/text";
import type { DesignDoc, DesignElement, Row } from "@/engine/types";
import { imageUrl } from "@/lib/api";

type Mode = { kind: "move" } | { kind: "scale" } | { kind: "width"; side: 1 | -1 } | { kind: "height" } | { kind: "rotate" };
interface Drag { mode: Mode; start: Pt; el: DesignElement; moved: boolean }

interface Props {
  doc: DesignDoc; piece: Piece; fonts: FontMap; row?: Row; selected: string | null; bad: Set<string>;
  onSelect: (id: string | null) => void;
  /** Live change while dragging. `commit` marks the end, which becomes one undo step. */
  onChange: (el: DesignElement, commit: boolean) => void;
  onEditText: () => void;
}

/**
 * The artboard. Works in millimetres throughout. Every move, resize and turn is
 * passed through clampBox, so an element physically cannot leave the safe area.
 */
export function Canvas({ doc, piece: p, fonts, row, selected, bad, onSelect, onChange, onEditText }: Props) {
  const svg = useRef<SVGSVGElement>(null), drag = useRef<Drag | null>(null);
  const [unit, setUnit] = useState(0.5), [guides, setGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const pad = p.bleed + Math.max(p.w, p.h) * 0.07, box = { x: -pad, y: -pad, w: p.w + 2 * pad, h: p.h + 2 * pad };
  const edges = useMemo(() => safeEdges(p.shape, p.w, p.h, p.safe), [p.shape, p.w, p.h, p.safe]), centre: Pt = [p.w / 2, p.h / 2];
  const trim = toD(outline(p.shape, p.w, p.h)), sel = doc.elements.find((e) => e.id === selected);

  // Handles stay the same size on screen whatever the product size.
  useEffect(() => {
    const el = svg.current!, measure = () => { const m = el.getScreenCTM(); if (m?.a) setUnit(1 / m.a); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [box.w, box.h]);

  /** Dashed safe line: the trim outline pulled in by the safe distance. */
  const safeLine = useMemo(() => {
    const poly = toPolygon(outline(p.shape, p.w, p.h), 20);
    return "M" + poly.map(([x, y]) => { const c = clampBox({ x, y, w: 0.001, h: 0.001, rotation: 0 }, edges, [p.w / 2, p.h / 2]); return `${c.x.toFixed(2)} ${c.y.toFixed(2)}`; }).join("L") + "Z";
  }, [edges, p.shape, p.w, p.h]);

  const at = (e: { clientX: number; clientY: number }): Pt => { const m = svg.current!.getScreenCTM()!.inverse(); return [e.clientX * m.a + m.e, e.clientY * m.d + m.f]; };

  function begin(e: RPointer, el: DesignElement, mode: Mode) {
    if (e.button) return;
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    onSelect(el.id);
    drag.current = { mode, start: at(e), el, moved: false };
  }

  function next(d: Drag, now: Pt, shift: boolean): DesignElement {
    const { el, mode } = d, [dx, dy] = [now[0] - d.start[0], now[1] - d.start[1]], a = (el.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    if (mode.kind === "move") {
      const b = { ...el, x: el.x + dx, y: el.y + dy }, snap = 6 * unit;
      const gx = Math.abs(b.x - centre[0]) < snap, gy = Math.abs(b.y - centre[1]) < snap;
      if (gx) b.x = centre[0]; if (gy) b.y = centre[1];
      setGuides({ x: gx, y: gy });
      return clampBox(b, edges, centre);
    }
    if (mode.kind === "rotate") {
      const angle = (Math.atan2(now[1] - el.y, now[0] - el.x) * 180) / Math.PI + 90, step = shift ? 15 : 1;
      let r = Math.round(angle / step) * step;
      for (const q of [0, 90, 180, 270]) if (Math.abs((((r - q) % 360) + 540) % 360 - 180) < 3) r = q;
      return clampBox({ ...el, rotation: ((r % 360) + 360) % 360 }, edges, centre);
    }
    // Pointer position in the element's own, unrotated space.
    const lx = (now[0] - el.x) * cos + (now[1] - el.y) * sin, ly = -(now[0] - el.x) * sin + (now[1] - el.y) * cos;
    if (mode.kind === "scale") {
      const s0x = (d.start[0] - el.x) * cos + (d.start[1] - el.y) * sin, s0y = -(d.start[0] - el.x) * sin + (d.start[1] - el.y) * cos;
      const k = Math.max(0.05, Math.hypot(lx, ly) / Math.hypot(s0x, s0y)), min = 2 / Math.min(el.w, el.h);
      return scaled(el, Math.max(k, min));
    }
    if (mode.kind === "width") { const w = Math.max(3, el.w / 2 + lx * mode.side), shiftX = ((w - el.w) / 2) * mode.side; return clampBox({ ...el, w, x: el.x + shiftX * cos, y: el.y + shiftX * sin }, edges, centre); }
    const h = Math.max(1, el.h / 2 + ly), sh = (h - el.h) / 2;
    return clampBox({ ...el, h, x: el.x - sh * sin, y: el.y + sh * cos }, edges, centre);
  }

  /** Scales box and type together, and keeps the type in step if the print area stops the box early. */
  function scaled(el: DesignElement, k: number): DesignElement {
    const b = clampBox({ ...el, w: el.w * k, h: el.h * k }, edges, centre), real = b.w / el.w;
    return b.type === "text" && el.type === "text" ? { ...b, maxPt: +Math.min(1200, Math.max(3, el.maxPt * real)).toFixed(1), minPt: +Math.min(el.minPt, Math.max(3, el.maxPt * real)).toFixed(1) } : b;
  }

  function move(e: RPointer) {
    const d = drag.current; if (!d) return;
    const now = at(e);
    if (!d.moved && Math.hypot(now[0] - d.start[0], now[1] - d.start[1]) < 3 * unit) return; // a tap is not a drag
    d.moved = true;
    onChange(next(d, now, e.shiftKey), false);
  }
  function end(e: RPointer) {
    const d = drag.current; drag.current = null; setGuides({ x: false, y: false });
    if (d?.moved) onChange(next(d, at(e), e.shiftKey), true);
    setGuides({ x: false, y: false });
  }

  const href = (id: string) => imageUrl(id, p.mono), html = (s: string) => ({ __html: s });
  const hs = 13 * unit, handle = (key: string, [x, y]: Pt, mode: Mode, cursor: string, round = false) => sel && (
    <g key={key} style={{ cursor, touchAction: "none" }} onPointerDown={(e) => begin(e, sel, mode)}>
      <circle cx={x} cy={y} r={hs * 1.35} fill="transparent" />
      <rect x={x - hs / 2} y={y - hs / 2} width={hs} height={hs} rx={round ? hs / 2 : hs * 0.18} fill="#fff" stroke="var(--color-accent)" strokeWidth={2 * unit} />
    </g>
  );
  const c = sel && corners(sel), mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const top = c && mid(c[0], c[1]), rot = sel && top && ([top[0] + Math.sin((sel.rotation * Math.PI) / 180) * 26 * unit, top[1] - Math.cos((sel.rotation * Math.PI) / 180) * 26 * unit] as Pt);
  const b = p.bleed;

  return (
    <svg ref={svg} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="size-full touch-none select-none" onPointerDown={() => onSelect(null)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} role="application" aria-label="Artboard. Choose elements from the layer list to edit them with the keyboard">
      <defs><clipPath id="d-trim"><path d={trim} /></clipPath><clipPath id="d-bleed"><rect x={-b} y={-b} width={p.w + 2 * b} height={p.h + 2 * b} /></clipPath></defs>
      {b > 0 && <rect x={-b} y={-b} width={p.w + 2 * b} height={p.h + 2 * b} fill="#fff" />}
      <path d={trim} fill={p.ground} style={{ filter: "drop-shadow(0 2px 5px rgb(20 23 26 / 0.18))" }} />
      <g clipPath="url(#d-bleed)" dangerouslySetInnerHTML={html(paintBackground(doc, p).map((x) => paintToSvg(x, href)).join(""))} />
      {doc.elements.map((el) => {
        const cs = corners(el);
        return (
          <g key={el.id} style={{ cursor: "move", touchAction: "none" }} onPointerDown={(e) => begin(e, el, { kind: "move" })} onDoubleClick={() => el.type === "text" && onEditText()}>
            <g dangerouslySetInnerHTML={html(paintElement(el, fonts, row).map((x) => paintToSvg(x, href)).join(""))} />
            <path d={`M${cs.map((q) => q.join(" ")).join("L")}Z`} fill="transparent" stroke={bad.has(el.id) ? "var(--color-bad)" : "none"} strokeWidth={2 * unit} strokeDasharray={`${5 * unit} ${3 * unit}`} />
          </g>
        );
      })}
      <g pointerEvents="none">
        {b > 0 && <path d={toD(rectPath(-b, -b, p.w + 2 * b, p.h + 2 * b)) + trim} fillRule="evenodd" fill="#eceff0" fillOpacity={0.62} />}
        {holePaths(p).map((h, i) => <path key={i} d={toD(h)} fill="var(--color-stock)" stroke="#87929a" strokeWidth={unit} />)}
        <path d={trim} fill="none" stroke="var(--color-ink)" strokeWidth={1.2 * unit} />
        <path d={safeLine} fill="none" stroke="var(--color-cyan)" strokeWidth={1.2 * unit} strokeDasharray={`${5 * unit} ${4 * unit}`} />
        {guides.x && <path d={`M${centre[0]} ${-b}V${p.h + b}`} stroke="var(--color-accent)" strokeWidth={unit} />}
        {guides.y && <path d={`M${-b} ${centre[1]}H${p.w + b}`} stroke="var(--color-accent)" strokeWidth={unit} />}
        {c && <path d={`M${c.map((q) => q.join(" ")).join("L")}Z`} fill="none" stroke="var(--color-accent)" strokeWidth={2 * unit} />}
        {rot && top && <path d={`M${top.join(" ")}L${rot.join(" ")}`} stroke="var(--color-accent)" strokeWidth={1.5 * unit} />}
      </g>
      {sel && c && rot && <>
        {c.map((q, i) => handle(`c${i}`, q, { kind: "scale" }, i % 2 ? "nesw-resize" : "nwse-resize"))}
        {sel.type !== "image" && <>{handle("e", mid(c[1], c[2]), { kind: "width", side: 1 }, "ew-resize", true)}{handle("w", mid(c[3], c[0]), { kind: "width", side: -1 }, "ew-resize", true)}{handle("s", mid(c[2], c[3]), { kind: "height" }, "ns-resize", true)}</>}
        {handle("r", rot, { kind: "rotate" }, "grab", true)}
      </>}
    </svg>
  );
}
