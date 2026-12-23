import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/http";
import { listProducts } from "@/server/services/catalogue";

export const dynamic = "force-dynamic"; // products are added in the admin area, not at build time

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const products = await listProducts();
  return ["", "/products", "/work", ...products.map((p) => `/products/${p.id}`)].map((path) => ({ url: siteUrl() + path }));
}
