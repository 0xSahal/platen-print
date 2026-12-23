import { uploadView } from "@/server/views";
import { idParam, route } from "@/server/http";
import { finishUpload } from "@/server/services/uploads";

export const maxDuration = 60;
export const POST = route<{ id: string }>("user", async ({ params, user }) => uploadView(await finishUpload(user, idParam(params))));
