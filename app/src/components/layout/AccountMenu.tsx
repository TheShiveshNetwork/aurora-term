import { CloudUpload, Github, User } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import * as cloud from "../../lib/cloud";
import { errorMessage } from "../../lib/errors";
import type { AuthStatus } from "../../lib/ipc";
import { restoreSettings, uploadSettings } from "../../lib/settingsSync";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useUpdateStore } from "../../stores/useUpdateStore";
import { Button } from "../ui/Button";
import { MenuView, MenuViewSeparator } from "../ui/MenuView";

/** Takes over the settings from the cloud, or fills the cloud when it has none. */
async function syncSettings() {
  if (!(await restoreSettings())) await uploadSettings();
}

export function AccountMenu() {
  const [isOpen, setIsOpen] = useState(false);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isSynced = useSettingsStore((state) => state.cloudSynced);
  const hasUpdate = useUpdateStore((state) => state.info?.available ?? false);
  const isSignedIn = auth?.signed_in ?? false;

  const loadAuth = useCallback(() => {
    cloud
      .authStatus()
      .then(setAuth)
      .catch((reason) => console.warn("Failed to read the account:", reason));
  }, []);
  useEffect(() => {
    loadAuth();
    return cloud.onAuthChange(loadAuth);
  }, [loadAuth]);

  const run = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason));
    }
    setIsBusy(false);
  };

  const accent = isSignedIn
    ? "bg-[rgba(90,200,150,0.14)] text-[#5AC896]"
    : "bg-[rgba(154,124,255,0.12)] text-[#9A7CFF]";
  return (
    <div className="relative" data-tauri-no-drag>
      <button
        className={`p-0.5 rounded-full transition-all cursor-pointer mr-1 ml-0.5 relative outline-1 hover:outline-2 hover:outline-[rgba(154,124,255,0.35)] ${
          isSignedIn ? "outline-[rgba(90,200,150,0.35)]" : "outline-[rgba(154,124,255,0.2)]"
        }`}
        onClick={() => setIsOpen(!isOpen)}
        title="Account & Sync"
      >
        <span className={`w-7 h-7 rounded-full flex items-center justify-center ${accent}`}>
          <User size={13} />
        </span>
        {hasUpdate && (
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF6B6B] border-2 border-[#0A0D14]" />
        )}
      </button>

      <MenuView open={isOpen} onClose={() => setIsOpen(false)} className="absolute right-0 mt-1.5 w-72">
        <div className="px-3 pt-2 pb-1 flex items-center gap-2">
          <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${accent}`}>
            <User size={14} />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-semibold truncate text-[#E8EAF0]">
              {isSignedIn ? (auth?.username ?? auth?.email) : "Authenticate"}
            </div>
            {!isSignedIn && <div className="text-[11px] text-[rgba(232,234,240,0.35)]">Sign in to sync settings</div>}
          </div>
        </div>

        {error && (
          <div className="mx-2 my-1 px-2.5 py-1.5 text-[11px] rounded-md text-[#FF6B6B] bg-[rgba(255,107,107,0.08)]">
            {error}
          </div>
        )}

        <MenuViewSeparator />
        <div className="px-2 py-1">
          {isSignedIn ? (
            <>
              <div className="px-1.5 pb-1 text-[11px] font-semibold tracking-wider text-[rgba(232,234,240,0.35)]">
                Settings Sync
              </div>
              <Button
                variant="secondary"
                size="md"
                className="w-full"
                disabled={isBusy || isSynced}
                onClick={() => run(syncSettings)}
              >
                <CloudUpload size={13} /> Sync settings
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="md"
              className="w-full"
              disabled={isBusy}
              onClick={() => run(async () => setAuth(await cloud.signInOAuth()))}
            >
              <Github size={13} /> Continue with GitHub
            </Button>
          )}
        </div>
      </MenuView>
    </div>
  );
}
