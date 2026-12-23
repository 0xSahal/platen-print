import { defaultSelection } from "@/engine/pricing";
import { SHAPE_IDS, type ProductConfig, type Selection, type ShapeId } from "@/engine/types";

/** Keeps a configuration in the URL, so links, back buttons and logins never lose it. */
export function toQuery(s: Selection): string {
  const q = new URLSearchParams({ shape: s.shape, w: String(s.width), h: String(s.height), material: s.material, qty: String(s.quantity) });
  for (const [k, v] of Object.entries(s.options)) q.set(`o.${k}`, v);
  return q.toString();
}

/** Anything missing or out of range falls back to the product's default. */
export function fromQuery(config: ProductConfig, q: Record<string, string | string[] | undefined>): Selection {
  const d = defaultSelection(config), get = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  const num = (k: string, r: { min: number; max: number }, f: number, whole = false) => { const n = Number(get(k)); return get(k) && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, whole ? Math.round(n) : Math.round(n * 10) / 10)) : f; };
  const shape = get("shape") as ShapeId;
  return {
    shape: SHAPE_IDS.includes(shape) && config.shapes.some((s) => s.id === shape) ? shape : d.shape,
    width: num("w", config.width, d.width), height: num("h", config.height, d.height),
    material: config.materials.some((m) => m.id === get("material")) ? get("material")! : d.material,
    options: Object.fromEntries(config.options.map((o) => [o.id, o.choices.some((c) => c.id === get(`o.${o.id}`)) ? get(`o.${o.id}`)! : d.options[o.id]])),
    quantity: num("qty", config.quantity, d.quantity, true),
  };
}
