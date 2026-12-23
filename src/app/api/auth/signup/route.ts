import { z } from "zod";
import { createSession, rateLimit, register, setSessionCookie } from "@/server/auth";
import { sendEmail } from "@/server/services/email";
import { body, route } from "@/server/http";
import { emailField, passwordField } from "@/server/fields";

export const POST = route("public", async ({ req, ip }) => {
  const input = await body(req, z.object({ email: emailField, password: passwordField, name: z.string().trim().min(2, "Enter your name").max(80), company: z.string().trim().max(120).optional() }));
  await rateLimit(`signup:${ip}`, 10, 60);
  const user = await register(input);
  await setSessionCookie(await createSession(user.id));
  await sendEmail({ to: user.email, subject: "Welcome to Platen", lines: [`Hi ${user.name}. Your account is ready.`, "Your designs, proofs and orders are kept here, so repeat jobs take one click."], action: { label: "Start a design", path: "/products" } });
  return { ok: true, role: user.role };
});
