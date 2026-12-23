import { Action } from "@/components/action";
import { TabsNav } from "@/components/tabs-nav";
import { requireUser } from "@/server/auth";

export const metadata = { robots: { index: false } };
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/account");
  return <div className="wrap pt-4"><div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3"><TabsNav label="Your account" links={[{ href: "/account", label: "Orders", exact: true }, { href: "/account/designs", label: "Saved designs" }, { href: "/account/settings", label: "Profile" }]} /><Action url="/api/auth/logout" go="/" className="btn btn-bare btn-sm">Log out</Action></div>{children}</div>;
}
