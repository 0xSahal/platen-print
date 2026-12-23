import { idParam, route } from "@/server/http";
import { generateFiles } from "@/server/services/files";

export const maxDuration = 60;
/** Works for up to 20 seconds and reports progress, so the page can show a bar and call again. */
export const POST = route<{ id: string }>("admin", async ({ params }) => generateFiles(idParam(params), 20_000));
