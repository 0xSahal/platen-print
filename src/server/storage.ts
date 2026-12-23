import path from "node:path";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * File storage behind one small interface.
 * Local disk while developing; a private Supabase bucket once its keys are set.
 * Nothing here is ever public: downloads go through routes that check the role.
 */
export interface Storage {
  put(key: string, data: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  /** Short-lived link for large downloads, or null when the app must stream the bytes itself. */
  link(key: string, filename: string): Promise<string | null>;
  /** Where the browser should PUT a new file, or null to send it through the app. */
  uploadUrl(key: string): Promise<string | null>;
}

// turbopackIgnore: these are runtime files, so the build must not pack the project folder into the server code.
const ROOT = process.env.STORAGE_DIR ?? path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "files");

const local: Storage = {
  async put(key, data) { const p = resolve(key); await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, data); },
  get: (key) => readFile(/*turbopackIgnore: true*/ resolve(key)),
  remove: (key) => rm(resolve(key), { force: true }),
  link: async () => null,
  uploadUrl: async () => null,
};

function resolve(key: string) {
  const full = path.resolve(/*turbopackIgnore: true*/ ROOT, key);
  if (!full.startsWith(path.resolve(/*turbopackIgnore: true*/ ROOT) + path.sep)) throw new Error("Invalid storage key");
  return full;
}

const BUCKET = process.env.SUPABASE_BUCKET ?? "platen";
let client: SupabaseClient | undefined;
const bucket = () => (client ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })).storage.from(BUCKET);
const check = <T>(r: { data: T; error: { message: string } | null }) => { if (r.error || !r.data) throw new Error(`Storage: ${r.error?.message ?? "no data"}`); return r.data as NonNullable<T>; };

const supabase: Storage = {
  async put(key, data, mime) { check(await bucket().upload(key, data, { contentType: mime, upsert: true })); },
  async get(key) { return Buffer.from(await check(await bucket().download(key)).arrayBuffer()); },
  async remove(key) { await bucket().remove([key]); },
  async link(key, filename) { return check(await bucket().createSignedUrl(key, 60, { download: filename })).signedUrl; },
  async uploadUrl(key) { return check(await bucket().createSignedUploadUrl(key)).signedUrl; },
};

export const usingSupabaseStorage = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const storage: Storage = usingSupabaseStorage ? supabase : local;
