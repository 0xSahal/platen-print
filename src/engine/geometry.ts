import type { ShapeId } from "./types";

export type Pt = [number, number];
/** Absolute path commands in mm, y pointing down. */
export type Cmd =
  | { c: "M" | "L"; p: [Pt] }
  | { c: "Q"; p: [Pt, Pt] }
  | { c: "C"; p: [Pt, Pt, Pt] }
  | { c: "Z"; p: [] };

export interface Box { x: number; y: number; w: number; h: number; rotation: number; shape?: string }

const K = 0.5522847498; // circle-to-bezier constant
const M = (x: number, y: number): Cmd => ({ c: "M", p: [[x, y]] });
const L = (x: number, y: number): Cmd => ({ c: "L", p: [[x, y]] });
const C = (a: Pt, b: Pt, d: Pt): Cmd => ({ c: "C", p: [a, b, d] });
const Z: Cmd = { c: "Z", p: [] };

function roundedRect(x: number, y: number, w: number, h: number, r: number): Cmd[] {
  const k = r * (1 - K), X = x + w, Y = y + h;
  return [M(x + r, y), L(X - r, y), C([X - k, y], [X, y + k], [X, y + r]), L(X, Y - r), C([X, Y - k], [X - k, Y], [X - r, Y]),
    L(x + r, Y), C([x + k, Y], [x, Y - k], [x, Y - r]), L(x, y + r), C([x, y + k], [x + k, y], [x + r, y]), Z];
}

export const rectPath = (x: number, y: number, w: number, h: number): Cmd[] => [M(x, y), L(x + w, y), L(x + w, y + h), L(x, y + h), Z];

export function ellipsePath(cx: number, cy: number, rx: number, ry: number): Cmd[] {
  const kx = rx * K, ky = ry * K;
  return [M(cx + rx, cy), C([cx + rx, cy + ky], [cx + kx, cy + ry], [cx, cy + ry]), C([cx - kx, cy + ry], [cx - rx, cy + ky], [cx - rx, cy]),
    C([cx - rx, cy - ky], [cx - kx, cy - ry], [cx, cy - ry]), C([cx + kx, cy - ry], [cx + rx, cy - ky], [cx + rx, cy]), Z];
}

/** The trim (or cut) outline of a product, in mm from its top-left corner. */
export function outline(shape: ShapeId, w: number, h: number): Cmd[] {
  switch (shape) {
    case "rect": return rectPath(0, 0, w, h);
    case "rounded": return roundedRect(0, 0, w, h, Math.min(w, h) * 0.1);
    case "ellipse": return ellipsePath(w / 2, h / 2, w / 2, h / 2);
    case "board": // handlebar number board: wide shoulders, tapering to the stem
      return [M(w * 0.08, 0), L(w * 0.92, 0), C([w * 0.97, 0], [w, h * 0.03], [w, h * 0.08]), L(w, h * 0.55),
        C([w, h * 0.68], [w * 0.86, h * 0.86], [w * 0.74, h * 0.96]), C([w * 0.71, h * 0.985], [w * 0.68, h], [w * 0.64, h]),
        L(w * 0.36, h), C([w * 0.32, h], [w * 0.29, h * 0.985], [w * 0.26, h * 0.96]),
        C([w * 0.14, h * 0.86], [0, h * 0.68], [0, h * 0.55]), L(0, h * 0.08), C([0, h * 0.03], [w * 0.03, 0], [w * 0.08, 0]), Z];
    case "arch": {
      const r = Math.min(w / 2, h * 0.6);
      return [M(0, h), L(0, r), C([0, r * (1 - K)], [w / 2 - (w / 2) * K, 0], [w / 2, 0]), C([w / 2 + (w / 2) * K, 0], [w, r * (1 - K)], [w, r]), L(w, h), Z];
    }
    case "shield":
      return [M(0, 0), L(w, 0), L(w, h * 0.5), C([w, h * 0.76], [w * 0.76, h * 0.9], [w / 2, h]), C([w * 0.24, h * 0.9], [0, h * 0.76], [0, h * 0.5]), Z];
  }
}

/** Flattens curves so any outline can be treated as a polygon. All product shapes are convex. */
export function toPolygon(cmds: Cmd[], steps = 14): Pt[] {
  const pts: Pt[] = [];
  let cur: Pt = [0, 0];
  for (const cmd of cmds) {
    if (cmd.c === "Z") continue;
    if (cmd.c === "M" || cmd.c === "L") pts.push((cur = cmd.p[0]));
    else {
      const a = cmd.p[0], b = cmd.c === "C" ? cmd.p[1] : cmd.p[0], d = cmd.p[cmd.p.length - 1] as Pt;
      const s = cur;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        pts.push([0, 1].map((n) => u ** 3 * s[n] + 3 * u * u * t * a[n] + 3 * u * t * t * b[n] + t ** 3 * d[n]) as Pt);
      }
      cur = d;
    }
  }
  return pts.filter((p, i) => { const q = pts[(i + pts.length - 1) % pts.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
}

interface Edge { nx: number; ny: number; d: number }

/** Half-planes whose intersection is the shape shrunk by `inset`. */
export function safeEdges(shape: ShapeId, w: number, h: number, inset: number): Edge[] {
  const poly = toPolygon(outline(shape, w, h));
  const area = poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  const sign = area > 0 ? 1 : -1; // make every normal point inwards
  return poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nx = (-(q[1] - p[1]) / len) * sign, ny = ((q[0] - p[0]) / len) * sign;
    return { nx, ny, d: nx * p[0] + ny * p[1] + inset };
  });
}

export function corners(b: Box): Pt[] {
  const a = (b.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([sx, sy]) => {
    const dx = (sx * b.w) / 2, dy = (sy * b.h) / 2;
    return [b.x + dx * cos - dy * sin, b.y + dx * sin + dy * cos];
  });
}

/** The points that decide whether an element is inside: corners for boxes, the rim for ellipses. */
function hull(b: Box): Pt[] {
  if (b.shape !== "ellipse") return corners(b);
  const a = (b.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return Array.from({ length: 48 }, (_, i) => {
    const t = (i / 48) * 2 * Math.PI, dx = (b.w / 2) * Math.cos(t), dy = (b.h / 2) * Math.sin(t);
    return [b.x + dx * cos - dy * sin, b.y + dx * sin + dy * cos];
  });
}

/** How far a box pokes out of the area, in mm. Zero or less means it is inside. */
export function overhang(b: Box, edges: Edge[]): number {
  let worst = -Infinity;
  for (const [x, y] of hull(b)) for (const e of edges) worst = Math.max(worst, e.d - (e.nx * x + e.ny * y));
  return worst;
}

/** Extra breathing room allowed for floating-point noise, in mm. */
export const TOLERANCE = 0.05;

/**
 * Moves a box back inside the area, shrinking it only when moving is not enough.
 * This is what makes unprintable artwork impossible to create in the designer.
 */
export function clampBox<T extends Box>(box: T, edges: Edge[], centre: Pt): T {
  const b = { ...box };
  for (let shrink = 0; shrink < 80; shrink++) {
    for (let i = 0; i < 60; i++) {
      let worst = 0, edge: Edge | null = null;
      for (const [x, y] of hull(b)) for (const e of edges) {
        const out = e.d - (e.nx * x + e.ny * y);
        if (out > worst + 1e-9) { worst = out; edge = e; }
      }
      if (!edge || worst < 0.005) return b;
      b.x += edge.nx * worst; b.y += edge.ny * worst;
    }
    b.w *= 0.94; b.h *= 0.94;
    b.x += (centre[0] - b.x) * 0.1; b.y += (centre[1] - b.y) * 0.1;
  }
  return b;
}

/** Rotates and moves path commands drawn around the origin to a box's position. */
export function place(cmds: Cmd[], b: { x: number; y: number; rotation: number }): Cmd[] {
  const a = (b.rotation * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return cmds.map((c) => ({ c: c.c, p: (c.p as Pt[]).map(([x, y]) => [b.x + x * cos - y * sin, b.y + x * sin + y * cos] as Pt) }) as Cmd);
}

const n = (v: number) => +v.toFixed(2);
export const toD = (cmds: Cmd[]) => cmds.map((c) => c.c + (c.p as Pt[]).map((p) => `${n(p[0])} ${n(p[1])}`).join(" ")).join("");

export const MM_PER_PT = 25.4 / 72;
