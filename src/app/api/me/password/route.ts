import { z } from "zod";
import { changePassword, rateLimit } from "@/server/auth";
import { body, route } from "@/server/http";
import { passwordField } from "@/server/fields";

export const POST = route("user", async ({ req, user }) => {
  const { current, password } = await body(req, z.object({ current: z.string().min(1, "Enter your current password").max(200), password: passwordField }));
  await rateLimit(`password:${user.id}`, 10, 15);
  await changePassword(user, current, password);
});
