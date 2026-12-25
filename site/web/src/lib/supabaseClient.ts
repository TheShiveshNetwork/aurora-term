import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  "https://yybxsggbvuzjzlwlwbtv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  "sb_publishable_RLefJueP40i_3FjO_D_7zw_fBYcAoDb";

/** The site only signs in. The session belongs to the desktop app afterwards. */
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    // So that the URL we return to has a code in it that only this tab can use,
    // and not the tokens, which the analytics scripts could read.
    flowType: "pkce",
    storage: window.sessionStorage,
    // Supabase ends a session when its refresh token is used in two places.
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
