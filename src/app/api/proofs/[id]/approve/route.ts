import { filesInBackground } from "@/server/background";
import { idParam, route } from "@/server/http";
import { approveProof } from "@/server/services/orders";

export const maxDuration = 300;
export const POST = route<{ id: string }>("user", async ({ params, user, ip }) => { await filesInBackground(await approveProof(idParam(params), { user, ip })); });
