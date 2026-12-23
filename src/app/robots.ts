import type { MetadataRoute } from "next";
import { siteUrl } from "@/server/http";

/** Search engines get the shop, not anybody's account, checkout or the admin area. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/account", "/checkout", "/pay", "/api"] }, sitemap: `${siteUrl()}/sitemap.xml` };
}
