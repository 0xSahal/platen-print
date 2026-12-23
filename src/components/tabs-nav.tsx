"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Section links that mark where you are. `exact` is for the section's first page. */
export function TabsNav({ links, label, vertical }: { links: { href: string; label: string; exact?: boolean }[]; label: string; vertical?: boolean }) {
  const path = usePathname();
  return <nav aria-label={label} className={`flex gap-1 overflow-x-auto ${vertical ? "lg:flex-col" : ""}`}>{links.map((l) => { const on = l.exact ? path === l.href : path.startsWith(l.href); return <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined} className={`whitespace-nowrap rounded-md px-3.5 py-2 font-bold ${on ? (vertical ? "bg-white text-ink" : "bg-ink text-white") : vertical ? "text-[#dfe4e6] hover:bg-white/10" : "hover:bg-well"}`}>{l.label}</Link>; })}</nav>;
}
