function read(name: string): string {
  return Deno.env.get(name)?.trim() ?? "";
}

export const SUPABASE_URL = read("SUPABASE_URL").replace(/\/+$/, "");
/** Bypasses row level security, so it must never leave this function. */
export const SERVICE_KEY = read("SUPABASE_SECRET_KEY") || read("SUPABASE_SERVICE_ROLE_KEY");
export const GITHUB_REPO = read("AURORA_GITHUB_REPO");
export const GITHUB_TOKEN = read("AURORA_GITHUB_TOKEN");
/** Needed for `POST /v1/update/store`. Without it nobody can call that route. */
export const DEPLOY_TOKEN = read("AURORA_DEPLOY_TOKEN");
/** Supabase refuses larger objects. The limit depends on the plan. */
export const MAX_ASSET_BYTES = Number(read("AURORA_MAX_ASSET_BYTES")) || 50 * 1024 * 1024;
