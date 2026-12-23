import path from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
process.env.STORAGE_DIR ??= mkdtempSync(path.join(tmpdir(), "platen-"));
