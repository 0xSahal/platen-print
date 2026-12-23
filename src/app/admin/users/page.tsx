import type { Metadata } from "next";
import { count, desc, ilike, or } from "drizzle-orm";
import { Action } from "@/components/action";
import { dateFmt, Tag } from "@/components/ui";
import { requireAdmin } from "@/server/auth";
import { getDb, schema } from "@/server/db";

export const metadata: Metadata = { title: "Users" };
export default async function Users({ searchParams }: PageProps<"/admin/users">) {
  const me = await requireAdmin("/admin/users"), { q } = await searchParams, term = typeof q === "string" ? q.replaceAll("\0", "").trim() : "", { users, orders } = schema, like = `%${term.replace(/[\\%_]/g, "\\$&")}%`, db = await getDb();
  const [list, counts] = await Promise.all([db.select({ id: users.id, name: users.name, email: users.email, company: users.company, role: users.role, status: users.status, createdAt: users.createdAt }).from(users).where(term ? or(ilike(users.name, like), ilike(users.email, like), ilike(users.company, like)) : undefined).orderBy(desc(users.createdAt)).limit(200), db.select({ id: orders.userId, n: count() }).from(orders).groupBy(orders.userId)]), n = new Map(counts.map((c) => [c.id, c.n]));
  return (
    <><h1 className="mb-6 text-4xl">Users</h1><form className="mb-6 flex max-w-lg gap-3"><input name="q" type="search" aria-label="Search users" placeholder="Name, email or company" defaultValue={term} className="field" /><button className="btn btn-main">Search</button></form>
      <div className="overflow-x-auto rounded-lg bg-sheet"><table className="table"><caption className="sr-only">Users</caption><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Orders</th><th>Joined</th><th>Access</th></tr></thead><tbody>{list.map((u) => <tr key={u.id}><td><b>{u.name}</b><span className="block text-sm text-soft">{u.email}{u.company ? `, ${u.company}` : ""}</span></td><td>{u.role === "admin" ? <Tag tone="accent">Administrator</Tag> : "Customer"}</td><td>{u.status === "active" ? <Tag tone="ok">Active</Tag> : <Tag tone="bad">Suspended</Tag>}</td><td>{n.get(u.id) ?? 0}</td><td className="whitespace-nowrap">{dateFmt(u.createdAt)}</td><td>{u.id === me.id ? <span className="text-soft">You</span> : <span className="flex flex-wrap gap-2"><Action url={`/api/admin/users/${u.id}`} method="PATCH" data={{ role: u.role === "admin" ? "customer" : "admin" }} confirm={{ title: u.role === "admin" ? `Remove ${u.name} as administrator?` : `Make ${u.name} an administrator?`, body: u.role === "admin" ? "They will lose access to production and be signed out." : "They will see every order, customer and print file.", yes: "Change role" }}>{u.role === "admin" ? "Make customer" : "Make admin"}</Action><Action url={`/api/admin/users/${u.id}`} method="PATCH" data={{ status: u.status === "active" ? "suspended" : "active" }} confirm={u.status === "active" ? { title: `Suspend ${u.name}?`, body: "They will be signed out and unable to log in until you restore them.", yes: "Suspend" } : undefined}>{u.status === "active" ? "Suspend" : "Restore"}</Action></span>}</td></tr>)}</tbody></table>{!list.length && <p className="p-6 text-soft">Nobody matches that search.</p>}</div></>
  );
}
