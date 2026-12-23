import { image, idParam, route } from "@/server/http";
import { assertUploads, previewPng } from "@/server/services/uploads";

/** Always a PNG we made ourselves. Customer files are never served back as they came. */
export const GET = route<{ id: string }>("user", async ({ req, params, user }) => {
  const id = idParam(params);
  await assertUploads(user, [id]);
  return image(await previewPng(id, new URL(req.url).searchParams.has("mono")));
});
