import { callSupabase } from "./supabase.ts";

export type ReleaseKey = "app_release" | "lsp_release";

export interface Package {
  name: string;
  arch: string;
  size: number;
  url: string;
}

/** A row of `release_cache`, which is also what the update routes answer. */
export interface ReleaseRow {
  /** Null for the language servers, which are released without a version. */
  version: string | null;
  url: string | null;
  download_url: string | null;
  notes: string | null;
  published_at: string | null;
  packages: Package[] | null;
  mirrored_at: string | null;
}

interface StoredRow extends ReleaseRow {
  fetched_at: string;
}

const HOUR_MS = 60 * 60 * 1000;
/** How long a row is served before GitHub is asked again. */
const MAX_AGE_MS: Record<ReleaseKey, number> = {
  app_release: 3 * HOUR_MS,
  lsp_release: 24 * HOUR_MS,
};

export async function readRow(key: ReleaseKey): Promise<StoredRow | null> {
  const columns = "version,url,download_url,notes,published_at,packages,mirrored_at,fetched_at";
  const response = await callSupabase(`/rest/v1/release_cache?select=${columns}&key=eq.${key}`, {
    method: "GET",
  });
  const rows: StoredRow[] = await response.json();
  return rows[0] ?? null;
}

export function isFresh(key: ReleaseKey, row: StoredRow): boolean {
  return Date.now() - new Date(row.fetched_at).getTime() <= MAX_AGE_MS[key];
}

export async function writeRow(key: ReleaseKey, row: ReleaseRow): Promise<void> {
  // The primary key is another column, so the conflict has to be named.
  await callSupabase("/rest/v1/release_cache?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...row, key, fetched_at: new Date().toISOString() }),
  });
}

/** Lets a row be served for its full time again. */
export async function touchRow(key: ReleaseKey): Promise<void> {
  await callSupabase(`/rest/v1/release_cache?key=eq.${key}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ fetched_at: new Date().toISOString() }),
  });
}
