import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";
import { file, idParam, route } from "@/server/http";
import { assertUploads, MAX_UPLOAD, receiveUpload } from "@/server/services/uploads";
import { storage, usingSupabaseStorage } from "@/server/storage";

export const PUT = route<{ id: string }>("user", async ({ req, params, user }) => {
  if (usingSupabaseStorage) throw new AppError(404, "Files go straight to storage");
  if (Number(req.headers.get("content-length")) > MAX_UPLOAD) throw new AppError(413, "That file is over 40 MB");
  await receiveUpload(user, idParam(params), new Uint8Array(await req.arrayBuffer()));
});

/** The original file, for its owner and for staff doing the pre-press check. Always a download, never rendered. */
export const GET = route<{ id: string }>("user", async ({ params, user }) => {
  const [u] = await assertUploads(user, [idParam(params)]), link = await storage.link(u.storageKey, u.name);
  return link ? NextResponse.redirect(link) : file(await storage.get(u.storageKey), "application/octet-stream", u.name);
});
