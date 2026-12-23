import { idParam, route } from "@/server/http";
import { startPayment } from "@/server/services/payments";

export const POST = route<{ id: string }>("user", async ({ params, user }) => ({ url: await startPayment(user, idParam(params)) }));
