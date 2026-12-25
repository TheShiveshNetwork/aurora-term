import { useCallback, useEffect, useState } from "react";
import { authStatus, onAuthChange } from "../lib/cloud";
import { errorMessage } from "../lib/errors";
import type { AuthStatus } from "../lib/ipc";

/** The account of the user, and actions that are about it. */
export function useAccount() {
  const [account, setAccount] = useState<AuthStatus | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () => {
      authStatus()
        .then(setAccount)
        .catch((reason) => setError(errorMessage(reason)));
    };
    load();
    return onAuthChange(load);
  }, []);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
    }
    setIsBusy(false);
  }, []);

  return { account, isSignedIn: account?.signed_in ?? false, isBusy, error, run };
}
