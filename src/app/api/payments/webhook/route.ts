import { route } from "@/server/http";
import { filesInBackground } from "@/server/background";
import { handleWebhook } from "@/server/services/payments";

export const maxDuration = 300;
export const POST = route("public", async ({ req }) => {
  const id = await handleWebhook(await req.text(), req.headers.get("stripe-signature") ?? "");
  if (id) await filesInBackground(id);
});
