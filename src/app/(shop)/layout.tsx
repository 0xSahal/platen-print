import { SiteFooter, SiteHeader } from "@/components/site-header";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (<><a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-sheet focus:p-3">Skip to content</a><SiteHeader /><main id="main">{children}</main><SiteFooter /></>);
}
