import { SUPABASE_URL } from "./config.ts";
import { callSupabase } from "./supabase.ts";

const BUCKET = "aurora";
const PUBLIC_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
const MAX_LISTED = 1000;

export function isHosted(url: string): boolean {
  return url.startsWith(PUBLIC_PREFIX);
}

export async function ensureBucket(): Promise<void> {
  const settings = JSON.stringify({ id: BUCKET, name: BUCKET, public: true });
  try {
    await callSupabase(`/storage/v1/bucket/${BUCKET}`, { method: "PUT", body: settings });
  } catch {
    await callSupabase("/storage/v1/bucket", { method: "POST", body: settings });
  }
}

/** Returns the public address of the file. */
export async function uploadFile(path: string, bytes: ArrayBuffer): Promise<string> {
  await callSupabase(`/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: { "Content-Type": contentType(path), "x-upsert": "true" },
    body: bytes,
  });
  return PUBLIC_PREFIX + path;
}

function contentType(path: string): string {
  const name = path.toLowerCase();
  if (name.endsWith(".exe")) return "application/x-msdownload";
  if (name.endsWith(".msi")) return "application/x-msi";
  return "application/octet-stream";
}

/** The names of the files and folders in a folder. The root is an empty string. */
async function listFolder(folder: string): Promise<string[]> {
  const response = await callSupabase(`/storage/v1/object/list/${BUCKET}`, {
    method: "POST",
    body: JSON.stringify({ prefix: folder, limit: MAX_LISTED }),
  });
  const entries: Array<{ name: string }> = await response.json();
  return entries.map((entry) => entry.name);
}

async function deleteFolder(folder: string): Promise<void> {
  const names = await listFolder(folder);
  if (names.length === 0) return;
  await callSupabase(`/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    body: JSON.stringify({ prefixes: names.map((name) => `${folder}/${name}`) }),
  });
  console.log(`aurora-api: deleted ${names.length} files of ${folder}`);
}

/** Deletes the folders of all other app versions, as the bucket is small. */
export async function deleteOtherVersions(version: string): Promise<void> {
  for (const name of await listFolder("")) {
    if (/^\d+\.\d+\.\d+$/.test(name) && name !== version) await deleteFolder(name);
  }
}
