import { NextResponse } from "next/server";
import { file, idParam, route } from "@/server/http";
import { getFile, mimeFor } from "@/server/services/files";
import { storage } from "@/server/storage";

export const GET = route<{ id: string }>("admin", async ({ params }) => {
  const f = await getFile(idParam(params)), link = await storage.link(f.storageKey, f.name);
  return link ? NextResponse.redirect(link) : file(await storage.get(f.storageKey), mimeFor(f.kind), f.name);
});
