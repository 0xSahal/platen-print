import type { Metadata } from "next";
import Link from "next/link";
import { Action } from "@/components/action";
import { Logo } from "@/components/site-header";
import { TabsNav } from "@/components/tabs-nav";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: { default: "Production", template: "%s | Platen production" }, robots: { index: false } };
const links = [{ href: "/admin", label: "Pipeline", exact: true }, { href: "/admin/orders", label: "Jobs" }, { href: "/admin/products", label: "Products" }, { href: "/admin/users", label: "Users" }, { href: "/admin/reports", label: "Reports" }, { href: "/admin/emails", label: "Emails" }, { href: "/admin/settings", label: "Settings" }];
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)]">
      <aside className="flex flex-col gap-3 bg-ink p-4 text-white lg:sticky lg:top-0 lg:h-dvh lg:gap-7 lg:p-5"><div className="flex items-center justify-between"><Logo /><span className="lg:hidden"><Action url="/api/auth/logout" go="/" className="btn btn-sm underline">Log out</Action></span></div><TabsNav vertical label="Production" links={links} /><div className="mt-auto hidden gap-1 text-[0.95rem] lg:grid"><p className="font-bold">{user.name}</p><Link href="/" className="text-[#c3cbd0] hover:underline">View the shop</Link><Action url="/api/auth/logout" go="/" className="w-fit text-[#c3cbd0] hover:underline">Log out</Action></div></aside>
      <main className="min-w-0 p-4 sm:p-8">{children}</main>
    </div>
  );
}
