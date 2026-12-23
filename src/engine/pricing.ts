import type { Pricing, ProductConfig, Selection } from "./types";

/** Site-wide money rules, held in the settings table. */
export interface TaxSettings { currency: string; vatPct: number; deliveryPence: number; freeDeliveryFrom: number }

export const DEFAULT_TAX: TaxSettings = { currency: "GBP", vatPct: 20, deliveryPence: 650, freeDeliveryFrom: 10000 };

export interface PriceBreakdown {
  quantity: number;
  /** Undiscounted unit price in mills. */
  unitMills: number;
  discountPct: number;
  goods: number; discount: number; setup: number; minimumTopUp: number;
  delivery: number; net: number; vat: number; vatPct: number; gross: number;
  /** What one unit really costs including VAT but not delivery, in pence (fractional). */
  perUnitGross: number;
  nextTier: { from: number; pct: number } | null;
  currency: string;
}

/** Checks a selection against the product rules. Returns a customer-readable problem per field. */
export function validateSelection(config: ProductConfig, s: Selection): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [key, label] of [["width", "Width"], ["height", "Height"]] as const) {
    const { min, max } = config[key];
    if (!Number.isFinite(s[key]) || s[key] < min || s[key] > max) errors[key] = `${label} must be between ${min} and ${max} mm`;
  }
  const q = config.quantity;
  if (!Number.isInteger(s.quantity) || s.quantity < q.min || s.quantity > q.max)
    errors.quantity = `Quantity must be a whole number from ${q.min} to ${q.max.toLocaleString("en-GB")}`;
  if (!config.shapes.some((x) => x.id === s.shape)) errors.shape = "Choose a shape";
  if (!config.materials.some((x) => x.id === s.material)) errors.material = "Choose a material";
  for (const o of config.options)
    if (!o.choices.some((c) => c.id === s.options[o.id])) errors[o.id] = `Choose ${o.label.toLowerCase()}`;
  return errors;
}

export function defaultSelection(config: ProductConfig): Selection {
  return {
    shape: config.shapes[0].id,
    width: config.width.default, height: config.height.default,
    material: config.materials[0].id,
    options: Object.fromEntries(config.options.map((o) => [o.id, o.choices[0].id])),
    quantity: config.quantity.default,
  };
}

/** The best volume tier reached by a quantity. Tier order in the database does not matter. */
export function tierFor(pricing: Pricing, quantity: number) {
  const sorted = [...pricing.tiers].sort((a, b) => a.from - b.from);
  return { current: sorted.filter((t) => quantity >= t.from).pop() ?? null, next: sorted.find((t) => quantity < t.from) ?? null };
}

/**
 * The one and only price function. The browser calls it for the live price and
 * the server calls it again for the charge, so the two can never disagree.
 * Rounding to whole pence happens once per printed line, never per unit.
 */
export function calculatePrice(config: ProductConfig, pricing: Pricing, s: Selection, tax: TaxSettings): PriceBreakdown {
  const material = config.materials.find((m) => m.id === s.material) ?? config.materials[0];
  const areaCm2 = (s.width * s.height) / 100;
  const adders = config.options.reduce((sum, o) => sum + (o.choices.find((c) => c.id === s.options[o.id])?.add ?? 0), 0);
  const unitMills = Math.round(pricing.unit + areaCm2 * material.rate + adders);
  const { current, next } = tierFor(pricing, s.quantity);
  const discountPct = current?.pct ?? 0;

  const goods = Math.round((unitMills * s.quantity) / 10);
  const discount = Math.round((goods * discountPct) / 100);
  const beforeMinimum = goods - discount + pricing.setup;
  const minimumTopUp = Math.max(0, pricing.minimum - beforeMinimum);
  const product = beforeMinimum + minimumTopUp;
  const delivery = product >= tax.freeDeliveryFrom ? 0 : tax.deliveryPence;
  const net = product + delivery;
  const vat = Math.round((net * tax.vatPct) / 100);
  return {
    quantity: s.quantity, unitMills, discountPct, goods, discount, setup: pricing.setup, minimumTopUp,
    delivery, net, vat, vatPct: tax.vatPct, gross: net + vat,
    perUnitGross: (product * (1 + tax.vatPct / 100)) / s.quantity,
    nextTier: next, currency: tax.currency,
  };
}

export const formatMoney = (pence: number, currency = "GBP") =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(pence / 100);

/** Unit prices under a pound keep a tenth of a penny, e.g. "14.6p". */
export const formatUnit = (pence: number, currency = "GBP") =>
  pence < 100 && currency === "GBP" ? `${pence.toFixed(1)}p` : formatMoney(Math.round(pence), currency);
