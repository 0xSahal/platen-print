import { Zip, ZipPassThrough } from "fflate";
import { AppError } from "@/server/errors";
import { attachment, idParam, route } from "@/server/http";
import { listFiles } from "@/server/services/files";
import { getOrder, orderNo } from "@/server/services/orders";
import { storage } from "@/server/storage";

export const maxDuration = 300;
/** Streams every file for the approved proof as one ZIP, holding a single file in memory at a time. */
export const GET = route<{ id: string }>("admin", async ({ params, user }) => {
  const o = await getOrder(idParam(params), user), files = await listFiles(o.id);
  if (!o.filesReadyAt || !files.length) throw new AppError(409, "The print files are not ready yet");
  const name = `${orderNo(o)}_${o.product.code}`;
  let i = 0, zip: Zip;
  const stream = new ReadableStream<Uint8Array>({
    start(c) { zip = new Zip((err, chunk, final) => { if (err) return c.error(err); if (chunk.length) c.enqueue(chunk); if (final) c.close(); }); },
    async pull() {
      const f = files[i++];
      if (!f) { if (i === files.length + 1) zip.end(); return; }
      const entry = new ZipPassThrough(`${name}/${f.rowIndex === null ? "" : "rows/"}${f.name}`);
      zip.add(entry); entry.push(await storage.get(f.storageKey), true);
    },
  });
  return new Response(stream, { headers: attachment(`${name}.zip`, "application/zip") });
});
