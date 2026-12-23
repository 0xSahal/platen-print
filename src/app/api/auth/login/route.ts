import { z } from "zod";
import { createSession, login, rateLimit, setSessionCookie } from "@/server/auth";
import { body, route } from "@/server/http";
import { emailField } from "@/server/fields";

export const POST = route("public", async ({ req, ip }) => {
  const input = await body(req, z.object({ email: emailField, password: z.string().min(1, "Enter your password").max(200) }));
  await rateLimit(`login:${ip}`, 30, 15);
  await rateLimit(`login:${input.email.toLowerCase()}`, 10, 15);
  const user = await login(input.email, input.password), token = await createSession(user.id);
  await setSessionCookie(token);
  // Native apps have no cookie jar, so they can ask for the token and send it as a bearer header.
  return { ok: true, role: user.role, ...(req.headers.get("x-client") === "mobile" ? { token } : {}) };
});
