import { filesInBackground } from "@/server/background";
import { idParam, route } from "@/server/http";
import { simulatePayment } from "@/server/services/payments";

export const maxDuration = 300;
export const POST = route<{ id: string }>("user", async ({ params, user }) => {
  await simulatePayment(user, idParam(params));
  await filesInBackground(params.id); // reorders skip the proof step, so their files can start now
});
