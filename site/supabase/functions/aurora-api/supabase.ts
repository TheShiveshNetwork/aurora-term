import { SERVICE_KEY, SUPABASE_URL } from "./config.ts";

/** Calls Supabase with the service key. Throws when the answer is an error. */
export async function callSupabase(
  path: string,
  init: { method: string; headers?: Record<string, string>; body?: BodyInit },
): Promise<Response> {
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) {
    throw new Error(`${init.method} ${path} failed (${response.status}): ${await response.text()}`);
  }
  return response;
}
