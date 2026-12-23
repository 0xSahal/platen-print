import { z } from "zod";
import { createPasswordReset, rateLimit } from "@/server/auth";
import { sendEmail } from "@/server/services/email";
import { body, route } from "@/server/http";
import { emailField } from "@/server/fields";

export const POST = route("public", async ({ req, ip }) => {
  const { email } = await body(req, z.object({ email: emailField }));
  await rateLimit(`forgot:${ip}`, 8, 60);
  const r = await createPasswordReset(email);
  if (r) await sendEmail({ to: r.user.email, subject: "Reset your password", lines: ["Use the button below within one hour to choose a new password.", "If you did not ask for this, you can ignore this email."], action: { label: "Choose a new password", path: `/reset?token=${r.token}` }, secret: true });
  // The answer is the same either way, so this form cannot be used to find out who has an account.
});
