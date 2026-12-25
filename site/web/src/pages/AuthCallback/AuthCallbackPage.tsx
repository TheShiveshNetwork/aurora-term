import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { completeSignIn, handOffToApp } from "../../lib/aurora";

const HINT_DELAY_MS = 1500;

export default function AuthCallbackPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    completeSignIn().then(
      (completed) => isCurrent && setSession(completed),
      (reason: unknown) => isCurrent && setError(reason instanceof Error ? reason.message : String(reason)),
    );
    return () => {
      isCurrent = false;
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    // Browsers may ignore this without a click, so there is a button as well.
    handOffToApp(session);
    const timer = window.setTimeout(() => setShowHint(true), HINT_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [session]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-6">
      <div className="max-w-sm text-center">
        <img
          src="/aurora-icon.png"
          alt="Aurora"
          className="mx-auto mb-5 h-10 w-10 rounded-lg object-contain"
        />
        <p className="text-[14px] text-on-surface-variant">
          {error ? `Sign-in failed: ${error}` : session ? "Opening the Aurora app…" : "Completing sign in…"}
        </p>
        {error && (
          <a
            href="/signin"
            className="mt-5 inline-block rounded-full border border-outline bg-surface px-5 py-2.5 text-[13px] font-medium transition-colors hover:border-primary/50"
          >
            Back to sign in
          </a>
        )}
        {session && (
          <button
            type="button"
            onClick={() => handOffToApp(session)}
            className="mt-5 rounded-full border border-outline bg-surface px-5 py-2.5 text-[13px] font-medium transition-colors hover:border-primary/50"
          >
            Open Aurora app
          </button>
        )}
        {showHint && (
          <p className="mt-3 text-[12px] text-on-surface-variant/60">
            Aurora didn't open? Make sure the desktop app is installed and running, then click the
            button above.
          </p>
        )}
      </div>
    </div>
  );
}
