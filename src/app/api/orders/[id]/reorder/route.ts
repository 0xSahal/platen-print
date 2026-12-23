import { idParam, route } from "@/server/http";
import { reorder } from "@/server/services/orders";

export const POST = route<{ id: string }>("user", async ({ params, user }) => ({ id: (await reorder(user, idParam(params))).id }));
