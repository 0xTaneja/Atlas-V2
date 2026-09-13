import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
export const ROOT = fileURLToPath(new URL("../", import.meta.url));
// One persistent volume holds private state and the two explicitly public caches.
export const STORAGE = process.env.ATLAS_STORAGE_ROOT
  ? resolve(process.env.ATLAS_STORAGE_ROOT)
  : ROOT;
export const DATA = resolve(STORAGE, "data/runtime");
export const LEGACY = resolve(STORAGE, "data/legacy");
export const AVATARS = resolve(STORAGE, "public/avatars");
export const AVATAR_THUMBNAILS = resolve(STORAGE, "public/avatars-small");
export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw e;
  }
}
export async function writeJson(path: string, value: unknown) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(value));
  await rename(temp, path);
}
