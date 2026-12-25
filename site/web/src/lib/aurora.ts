import type { Session } from "@supabase/supabase-js";
import { WEB_URL } from "./appConfig";
import { supabase } from "./supabaseClient";

/** Fixed, and not from the URL: the tokens of the session go to this address. */
const DEEP_LINK = "aurora://auth/callback";

/** Returns the page of GitHub on which the user signs in. */
export async function startSignIn(): Promise<string> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: `${WEB_URL}/auth/callback`, skipBrowserRedirect: true },
  });
  if (error) throw error;
  return data.url;
}

/** Why the sign-in failed, if the page was opened with an error. */
export function readSignInError(): string | null {
  for (const part of [location.search, location.hash.replace(/^#/, "")]) {
    const params = new URLSearchParams(part);
    const error = params.get("error_description") ?? params.get("error");
    if (error) return error;
  }
  return null;
}

let completion: Promise<Session> | undefined;

async function exchangeCode(): Promise<Session> {
  const code = new URLSearchParams(location.search).get("code");
  if (!code) throw new Error("Missing authorization code");
  history.replaceState({}, "", location.pathname);
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw error;
  return data.session;
}

/** Completes the sign-in. A code works only once, so further calls get the same session. */
export function completeSignIn(): Promise<Session> {
  completion ??= exchangeCode();
  return completion;
}

export function handOffToApp({ access_token, refresh_token }: Session): void {
  location.href = `${DEEP_LINK}#${new URLSearchParams({ access_token, refresh_token })}`;
}
