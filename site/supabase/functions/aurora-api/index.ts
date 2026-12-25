import { type Context, Hono } from "npm:hono@4";
import { cors } from "npm:hono@4/cors";
import type { ReleaseKey } from "./cache.ts";
import { DEPLOY_TOKEN } from "./config.ts";
import { latestRelease, parseStoreTarget, storeAppRelease } from "./releases.ts";

/**
 * The update feed of Aurora. It answers which release is the latest, and copies
 * its files into Supabase Storage. Sign-in and the sync of settings do not go
 * through here: the apps talk to Supabase directly. See README.md.
 */
const app = new Hono().basePath("/aurora-api");

// Everything a browser may read here is public.
app.use("*", cors({ origin: "*", allowMethods: ["GET"] }));

app.get("/v1/health", (c) => c.json({ ok: true }));

const answerLatest = (key: ReleaseKey) => async (c: Context) => {
  const release = await latestRelease(key);
  return release ? c.json(release) : c.json({ error: "not found" }, 404);
};
app.get("/v1/update/latest", answerLatest("app_release"));
app.get("/v1/update/lsp", answerLatest("lsp_release"));

/** Called by `mirror-store.yml` after a release. */
app.post("/v1/update/store", async (c) => {
  // Without a token everybody could replace the installers that the app runs.
  if (!DEPLOY_TOKEN || c.req.header("authorization") !== `Bearer ${DEPLOY_TOKEN}`) {
    return c.json({ error: "unauthorized" }, 401);
  }
  let target;
  try {
    target = parseStoreTarget(c.req.query("repo"), c.req.query("tag"));
  } catch {
    return c.json({ error: "invalid store target" }, 400);
  }
  try {
    const release = await storeAppRelease(target);
    return release ? c.json(release) : c.json({ error: "no app release" }, 404);
  } catch (error) {
    console.error("aurora-api: could not store the release:", error);
    return c.json({ error: error instanceof Error ? error.message : String(error) }, 500);
  }
});

Deno.serve(app.fetch);
