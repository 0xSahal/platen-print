/** Error from the API with a message that is ready to show, plus per-field problems. */
export class ApiError extends Error { constructor(message: string, public status: number, public fields: Record<string, string> = {}) { super(message); } }

export async function api<T = unknown>(path: string, method = "GET", data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, headers: data === undefined ? undefined : { "content-type": "application/json" }, body: data === undefined ? undefined : JSON.stringify(data) });
  } catch { throw new ApiError("We could not reach the server. Check your connection and try again", 0); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? "Something went wrong. Please try again", res.status, json.fields);
  return json as T;
}

export interface UploadResult { id: string; name: string; size: number; hasPreview: boolean; meta: { pxW?: number; pxH?: number; mmW?: number; mmH?: number; pages?: number; notes?: string[] } }

/** Sends a file straight to storage, with progress, then has the server check it. */
export async function uploadFile(file: File, purpose: "image" | "artwork" | "proof", onProgress?: (pct: number) => void): Promise<UploadResult> {
  const { id, url } = await api<{ id: string; url: string }>("/api/uploads", "POST", { name: file.name, size: file.size, purpose });
  await new Promise<void>((ok, bad) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("content-type", "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status < 300 ? ok() : bad(new ApiError("The upload did not finish. Please try again", x.status)));
    x.onerror = () => bad(new ApiError("The upload was interrupted. Please try again", 0));
    x.send(file);
  });
  return api<UploadResult>(`/api/uploads/${id}/finish`, "POST");
}
export const imageUrl = (id: string, mono = false) => `/api/uploads/${id}/image${mono ? "?mono" : ""}`;
