import { createClient } from "@supabase/supabase-js";
import { listen } from "@tauri-apps/api/event";
import { onOpenUrl } from "@tauri-apps/plugin-deep-link";
import { system, type AppConfig, type AuthStatus } from "./ipc";
import { notifyError } from "./notify";
import { WEB_AUTH_URL } from "../../configs/appConfig";

// The desktop talks to Supabase directly with the publishable key (public by
// design). All reads/writes go through Row Level Security, so a user can only
// ever touch their own `configs` / `users` rows - never another account's, and
// the service-role key is never present in the app.
const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ??
  "https://yybxsggbvuzjzlwlwbtv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ??
  "sb_publishable_RLefJueP40i_3FjO_D_7zw_fBYcAoDb";


const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    // The WebView persists the session locally; the deep link hands a fresh
    // session to us when the user signs in through the web companion.
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

const AUTH_CHANGED = "aurora-auth-changed";
const SIGN_IN_STARTED = "aurora-sign-in-started";
const SIGN_IN_TIME_MS = 15 * 60 * 1000;

// Mirrors the function/Rust algorithm: SHA-256 over canonical JSON with
// recursively sorted object keys, so the hash is stable across clients.

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === "object" && value.constructor === Object) {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[k] = canonicalJson((value as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return value;
}

function contentHash(payload: unknown): Promise<string> {
  return sha256Hex(JSON.stringify(canonicalJson(payload)));
}

export async function authStatus(): Promise<AuthStatus> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return { signed_in: false, email: null, username: null };
  const u = session.user;
  const names: unknown[] = [u.user_metadata.user_name, u.user_metadata.name, u.email];
  const username = names.find((name) => typeof name === "string") ?? null;
  return { signed_in: true, email: u.email ?? null, username };
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
  window.dispatchEvent(new CustomEvent(AUTH_CHANGED));
}

export function onAuthChange(cb: () => void): () => void {
  window.addEventListener(AUTH_CHANGED, cb);
  return () => window.removeEventListener(AUTH_CHANGED, cb);
}

// Open the web companion in the system browser; it performs the OAuth and
// deep-links the resulting Supabase session back to this app.
export async function signInOAuth(): Promise<AuthStatus> {
  localStorage.setItem(SIGN_IN_STARTED, String(Date.now()));
  await system.openExternalUrl(WEB_AUTH_URL);
  // The real sign-in completes via the deep-link handler below.
  return authStatus();
}

// The app never auto-syncs. The user explicitly uploads the current config to
// the cloud, or downloads (and applies) the cloud config, via the UI buttons.
// Each operation is a plain upsert / read of the user's `configs` row, so there
// is no conflict resolution or merge step.

export async function uploadSettings(cfg: AppConfig): Promise<void> {
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) throw new Error("Not signed in");
  const userId = userData.user.id;

  const version = await contentHash(cfg);
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("configs")
    .upsert({ user_id: userId, version, payload: cfg, updated_at: now }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
}

interface RemoteConfig {
  /** Written by any version of the app, so its shape is not known. */
  payload: unknown;
}

export async function downloadSettings(): Promise<RemoteConfig | null> {
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) throw new Error("Not signed in");
  const userId = userData.user.id;

  const { data, error } = await supabase
    .from("configs")
    .select("payload")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Whether the user started a sign-in that is still open. Any website can open a
 * sign-in link, and could sign the user in to an account of somebody else, who
 * would then receive their settings. Every window gets the link, so only the
 * first one that asks may use it.
 */
function claimSignIn(): boolean {
  const startedAt = Number(localStorage.getItem(SIGN_IN_STARTED));
  localStorage.removeItem(SIGN_IN_STARTED);
  return Date.now() - startedAt < SIGN_IN_TIME_MS;
}

async function importSessionFromUrl(url: string): Promise<void> {
  const [, hash = ""] = url.split("#");
  const params = new URLSearchParams(hash);
  const access = params.get("access_token");
  const refresh = params.get("refresh_token");
  if (!access || !refresh) return;
  if (!claimSignIn()) {
    console.warn("Ignored a sign-in link that this app did not ask for.");
    return;
  }
  const { error } = await supabase.auth.setSession({ access_token: access, refresh_token: refresh });
  if (error) throw new Error(error.message);
}

/** Follows the sign-in, which ends with a link that the web page opens. */
export function initCloud() {
  supabase.auth.onAuthStateChange(() => {
    window.dispatchEvent(new CustomEvent(AUTH_CHANGED));
  });

  // Windows and Linux start the app again for a link, and that instance sends it
  // here. macOS gives it to the running app.
  listen<string>("aurora-deep-link", ({ payload }) => {
    importSessionFromUrl(payload).catch(notifyError);
  }).catch(notifyError);
  onOpenUrl((urls) => {
    for (const url of urls) importSessionFromUrl(url).catch(notifyError);
  }).catch(notifyError);
}
