import { z } from "zod";

/**
 * Shared types for the whole platform.
 *
 * Everything in src/engine is pure TypeScript with no React, Next or Node
 * imports, so the browser designer, the server print engine and a future
 * mobile app can all run exactly the same rules.
 *
 * Units: lengths are millimetres, type sizes are points, money is integer
 * pence, and per-unit rates are "mills" (1/1000 of a pound, a tenth of a penny)
 * so that small sticker prices keep their precision.
 */

export const FONT_IDS = ["anton", "bebas", "archivo", "barlow", "poppins", "slab", "serif", "lobster"] as const;
export type FontId = (typeof FONT_IDS)[number];

export const SHAPE_IDS = ["rect", "rounded", "ellipse", "board", "arch", "shield"] as const;
export type ShapeId = (typeof SHAPE_IDS)[number];

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Colours must be 6-digit hex values");
const coord = z.number().finite().min(-2000).max(2000);
const id = z.string().regex(/^[\w-]{1,40}$/);

export const textElementSchema = z.object({
  id,
  type: z.literal("text"),
  /** May contain {{placeholders}} that a CSV merge fills in. */
  text: z.string().max(300),
  font: z.enum(FONT_IDS),
  color: hex,
  align: z.enum(["left", "center", "right"]),
  /** Preferred size. Shrink-to-fit only ever goes down from here. */
  maxPt: z.number().min(3).max(1200),
  minPt: z.number().min(3).max(1200),
  /** Letter spacing in thousandths of an em. */
  tracking: z.number().min(-100).max(500),
  /** Tightest tracking shrink-to-fit may use before reducing the size. */
  minTracking: z.number().min(-100).max(500),
  fit: z.boolean(),
  x: coord, y: coord,
  w: z.number().min(2).max(2000), h: z.number().min(1).max(2000),
  rotation: z.number().min(-360).max(360),
});

export const imageElementSchema = z.object({
  id,
  type: z.literal("image"),
  uploadId: z.string().uuid(),
  /** Pixel size of the source, used for the resolution check. */
  pxW: z.number().int().min(1).max(30000), pxH: z.number().int().min(1).max(30000),
  x: coord, y: coord,
  w: z.number().min(1).max(2000), h: z.number().min(1).max(2000),
  rotation: z.number().min(-360).max(360),
});

export const shapeElementSchema = z.object({
  id,
  type: z.literal("shape"),
  shape: z.enum(["rect", "ellipse"]),
  color: hex,
  x: coord, y: coord,
  w: z.number().min(0.2).max(2000), h: z.number().min(0.2).max(2000),
  rotation: z.number().min(-360).max(360),
});

export const elementSchema = z.discriminatedUnion("type", [textElementSchema, imageElementSchema, shapeElementSchema]);

const bandSchema = z.object({ mm: z.number().min(0).max(1000), color: hex });

/** A design. Elements stay inside the safe area; background and bands always run to full bleed. */
export const designDocSchema = z.object({
  v: z.literal(1),
  background: hex.nullable(),
  bandTop: bandSchema.nullable(),
  bandBottom: bandSchema.nullable(),
  elements: z.array(elementSchema).max(60),
});

export type TextElement = z.infer<typeof textElementSchema>;
export type ImageElement = z.infer<typeof imageElementSchema>;
export type ShapeElement = z.infer<typeof shapeElementSchema>;
export type DesignElement = z.infer<typeof elementSchema>;
export type DesignDoc = z.infer<typeof designDocSchema>;

const mm = z.number().positive().max(2000);
const choice = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(1).max(80),
  note: z.string().max(200).optional(),
});

/** Everything that makes one product behave like many. Stored as JSON on the product row. */
export const productConfigSchema = z.object({
  width: z.object({ min: mm, max: mm, default: mm }),
  height: z.object({ min: mm, max: mm, default: mm }),
  presets: z.array(z.object({ label: z.string(), w: mm, h: mm })),
  shapes: z.array(choice.extend({ id: z.enum(SHAPE_IDS) })).min(1),
  materials: z.array(choice.extend({
    /** Price in mills per square centimetre. */
    rate: z.number().min(0),
    swatch: hex,
  })).min(1),
  options: z.array(z.object({
    id: z.string(), label: z.string(),
    choices: z.array(choice.extend({ add: z.number().min(0) })).min(1),
  })),
  quantity: z.object({ min: z.number().int().min(1), max: z.number().int(), default: z.number().int() }),
  bleed: z.number().min(0).max(20),
  safe: z.number().min(0).max(40),
  dpi: z.number().int().min(150).max(1200),
  /** "mono" products (stamps, engraving) print in one ink only. */
  colour: z.enum(["full", "mono"]),
  minPt: z.number().min(3),
  /** Adds a CutContour spot-colour path to the production PDF. */
  cutLine: z.boolean(),
  /** Allows {{placeholders}} and CSV merge. */
  variable: z.boolean(),
  /** Fixing holes, as fractions of width/height plus a diameter in mm. */
  holes: z.array(z.object({ x: z.number(), y: z.number(), d: z.number() })),
});
export type ProductConfig = z.infer<typeof productConfigSchema>;

export const pricingSchema = z.object({
  /** Fixed charge per job, in pence. */
  setup: z.number().int().min(0),
  /** Base price per unit, in mills. */
  unit: z.number().min(0),
  /** Lowest net price for a job, in pence. */
  minimum: z.number().int().min(0),
  tiers: z.array(z.object({ from: z.number().int().min(2), pct: z.number().min(0).max(90) })),
});
export type Pricing = z.infer<typeof pricingSchema>;

/** What the customer picked. */
export const selectionSchema = z.object({
  shape: z.enum(SHAPE_IDS),
  width: z.number().finite(),
  height: z.number().finite(),
  material: z.string().max(40),
  options: z.record(z.string().max(40), z.string().max(40)),
  quantity: z.number().int(),
});
export type Selection = z.infer<typeof selectionSchema>;

export const variableDataSchema = z.object({
  columns: z.array(z.string().max(60)).max(20),
  rows: z.array(z.array(z.string().max(200)).max(20)).max(500),
});
export type VariableData = z.infer<typeof variableDataSchema>;

export type Row = Record<string, string>;

export interface Issue {
  level: "error" | "warning";
  code: string;
  message: string;
  elementId?: string;
}
