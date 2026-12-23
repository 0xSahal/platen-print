import type { Product, Template } from "@/server/db/schema";

/** A template drawn by the print engine, served as a cached SVG so pages stay light. */
export function TemplateArt({ product, t, className = "" }: { product: Pick<Product, "updatedAt">; t: Pick<Template, "id" | "name" | "width" | "height">; className?: string }) {
  return <img src={`/art/${t.id}?v=${product.updatedAt.getTime().toString(36)}`} alt={`${t.name} sample design`} width={t.width} height={t.height} loading="lazy" decoding="async" className={`w-full object-contain ${className}`} />;
}
