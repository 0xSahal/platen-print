import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import { siteUrl } from "../http";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function html(m: Message) {
  const url = m.action ? siteUrl() + m.action.path : null;
  return `<!doctype html><body style="margin:0;background:#eceeef;font-family:Arial,sans-serif;color:#15181b"><div style="max-width:540px;margin:0 auto;padding:32px 20px"><p style="font-size:22px;font-weight:bold;margin:0 0 20px">Platen</p><div style="background:#fff;padding:28px;border-radius:6px"><h1 style="font-size:20px;margin:0 0 14px">${esc(m.subject)}</h1>${m.lines.map((l) => `<p style="line-height:1.55;margin:0 0 12px">${esc(l)}</p>`).join("")}${url ? `<p style="margin:22px 0 0"><a href="${esc(url)}" style="background:#c9005f;color:#fff;padding:12px 20px;border-radius:4px;text-decoration:none;font-weight:bold">${esc(m.action!.label)}</a></p>` : ""}</div></div></body>`;
}

export interface Message { to: string; subject: string; lines: string[]; action?: { label: string; path: string }; orderId?: string; secret?: boolean }

/**
 * Records the message, then sends it. A mail problem never breaks an order:
 * failures are kept on the row and shown to staff under Admin > Emails.
 */
export async function sendEmail(m: Message) {
  try {
    const db = await getDb();
    // Reset links are credentials, so they are never kept where staff could read them once mail is live.
    const live = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
    const [row] = await db.insert(schema.emails).values({ to: m.to, subject: m.subject, body: m.lines.join("\n\n"), actionUrl: m.action && !(m.secret && (live || process.env.NODE_ENV === "production")) ? m.action.path : null, orderId: m.orderId, status: live ? "queued" : "logged" }).returning();
    if (!live) return;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: m.to, subject: m.subject, html: html(m), text: [...m.lines, m.action ? siteUrl() + m.action.path : ""].join("\n\n") }),
      signal: AbortSignal.timeout(10_000),
    }).catch((e: Error) => ({ ok: false, text: async () => e.message }));
    await db.update(schema.emails).set(res.ok ? { status: "sent" } : { status: "failed", error: (await res.text()).slice(0, 500) }).where(eq(schema.emails.id, row.id));
  } catch (e) { console.error("Email could not be recorded", e); }
}

export async function emailAdmins(m: Omit<Message, "to">) {
  const admins = await (await getDb()).query.users.findMany({ where: eq(schema.users.role, "admin") });
  await Promise.all(admins.filter((a) => a.status === "active").map((a) => sendEmail({ ...m, to: a.email })));
}
