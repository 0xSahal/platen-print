import { z } from "zod";
import { rateLimit, resetPassword } from "@/server/auth";
import { body, route } from "@/server/http";
import { passwordField } from "@/server/fields";

export const POST = route("public", async ({ req, ip }) => {
  const { token, password } = await body(req, z.object({ token: z.string().min(20).max(100), password: passwordField }));
  await rateLimit(`reset:${ip}`, 10, 60);
  await resetPassword(token, password);
});
