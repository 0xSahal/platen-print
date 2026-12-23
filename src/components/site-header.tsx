import Link from "next/link";
import { getUser } from "@/server/auth";
import { MobileMenu } from "./mobile-menu";

export const Logo = () => (
  <Link href="/" className="inline-flex items-center gap-2.5 font-head text-[1.7rem] font-bold leading-none tracking-tight" aria-label="Platen home">
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden><rect width="32" height="32" rx="5" fill="var(--color-accent)" /><g fill="none" stroke="#fff" strokeWidth="2.4"><circle cx="16" cy="16" r="6.5" /><path d="M16 4.5v23M4.5 16h23" /></g></svg>
    <span className="translate-y-[2px]">Platen</span>
  </Link>
);

export async function SiteHeader() {
  const user = await getUser();
  const links = [["/products", "Products"], ["/work", "Our work"], ["/#price", "Instant price"]] as const;
  const account = user ? ([user.role === "admin" ? "/admin" : "/account", user.role === "admin" ? "Production" : "Your account"] as const) : (["/login", "Log in"] as const);
  return (
    <header className="wrap relative z-20 flex items-center justify-between gap-4 py-4">
      <Logo />
      <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
        {[...links, account].map(([href, label]) => <Link key={href} href={href} className="py-2 font-bold decoration-accent decoration-2 underline-offset-8 hover:underline">{label}</Link>)}
        <Link href="/products" className="btn btn-main btn-sm min-h-11 px-5 text-base">Start a design</Link>
      </nav>
      <MobileMenu links={[...links, account]} />
    </header>
  );
}

export const SiteFooter = () => (
  <footer className="mt-24 bg-ink text-stock">
    <div className="flex h-3" aria-hidden>{["#009fe3", "#c9005f", "#ffd500", "#14171a", "#7fcff1", "#e480af", "#ffea80", "#898b8d"].map((c) => <i key={c} className="flex-1" style={{ background: c }} />)}</div>
    <div className="wrap grid gap-10 py-14 sm:grid-cols-[2fr_1fr_1fr]">
      <div><p className="font-head text-3xl font-bold">Platen</p><p className="mt-3 max-w-sm text-[#b9c2c7]">A demonstration print shop built for a development assessment. Designs shown are samples made in the Platen designer, and no goods are sold.</p></div>
      <nav aria-label="Shop" className="grid content-start gap-2.5"><Link href="/products" className="hover:underline">All products</Link><Link href="/work" className="hover:underline">Our work</Link><Link href="/#price" className="hover:underline">Instant price</Link></nav>
      <nav aria-label="Account" className="grid content-start gap-2.5"><Link href="/account" className="hover:underline">Your orders</Link><Link href="/account/designs" className="hover:underline">Saved designs</Link><Link href="/signup" className="hover:underline">Create an account</Link></nav>
    </div>
  </footer>
);
