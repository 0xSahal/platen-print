import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { Notice, Tag, timeFmt } from "@/components/ui";
import { getDb, schema } from "@/server/db";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Emails" };
export default async function Emails() {
  await requireAdmin("/admin/emails");
  const list = await (await getDb()).select().from(schema.emails).orderBy(desc(schema.emails.createdAt)).limit(100), live = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  return <><h1 className="mb-4 text-4xl">Emails</h1>{!live && <div className="mb-6"><Notice tone="warn">No email service is connected, so messages are recorded here instead of being sent.</Notice></div>}<ul className="overflow-hidden rounded-lg bg-sheet">{list.map((e) => <li key={e.id} className="border-b border-line last:border-0"><details><summary className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 hover:bg-stock"><b className="flex-1 basis-60">{e.subject}</b><span className="text-soft">{e.to}</span><span className="text-sm text-soft">{timeFmt(e.createdAt)}</span><Tag tone={e.status === "sent" ? "ok" : e.status === "failed" ? "bad" : "neutral"}>{{ sent: "Sent", failed: "Failed", queued: "Sending", logged: "Recorded" }[e.status] ?? e.status}</Tag></summary><div className="max-w-prose whitespace-pre-line px-4 pb-5">{e.body}{e.actionUrl && <p className="mt-3"><a className="link" href={e.actionUrl}>Open link</a></p>}{e.error && <p className="mt-3 text-bad">{e.error}</p>}</div></details></li>)}{!list.length && <li className="p-6 text-soft">No emails yet.</li>}</ul></>;
}
