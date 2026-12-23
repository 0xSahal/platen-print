import type { Upload } from "./db/schema";

/** The parts of an upload that are safe to send to the browser. Storage paths stay on the server. */
export const uploadView = (u: Upload) => ({ id: u.id, name: u.name, size: u.size ?? 0, hasPreview: Boolean(u.previewKey), meta: u.meta ?? {} });
export type UploadView = ReturnType<typeof uploadView>;
