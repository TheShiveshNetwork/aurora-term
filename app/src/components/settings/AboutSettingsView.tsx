import { ExternalLink, RefreshCw, X } from "lucide-react";
import { useUpdateChecks } from "../../hooks/useUpdateChecks";
import { useUpdateStore } from "../../stores/useUpdateStore";
import { Button } from "../ui/Button";
import { SectionTitle } from "./SettingsShared";

export default function AboutSettingsView() {
  useUpdateChecks();
  const { info, checking, refresh, dismiss, openRelease } = useUpdateStore();

  return (
    <div className="space-y-5" id="setting-about">
      <SectionTitle>About</SectionTitle>
      <div className="space-y-2 text-[12px] text-on-surface/60">
        <p>Aurora is an AI-native developer terminal.</p>
        <p className="pt-2 text-on-surface/35">
          It is open source, licensed under Apache-2.0, and we ship regular updates to make sure you love this software.
        </p>
      </div>

      <div id="setting-about-updates" className="space-y-3 pt-2">
        {info?.available ? (
          <div className="rounded-md px-3 py-2.5 space-y-2 bg-[rgba(255,107,107,0.06)] border border-[rgba(255,107,107,0.15)]">
            <div className="text-[12px] flex items-center gap-1.5 text-[#FF6B6B]">
              <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-[#FF6B6B]" />
              Aurora {info.latest_version} is available
              <span className="ml-auto text-[10px] text-[rgba(232,234,240,0.4)]">v{info.current_version}</span>
            </div>
            <div className="flex gap-1.5">
              <Button variant="primary" size="sm" className="flex-1" onClick={openRelease}>
                <ExternalLink size={12} /> View on GitHub
              </Button>
              <Button variant="ghost" size="sm" onClick={dismiss} title="Dismiss this version">
                <X size={13} />
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" size="sm" onClick={refresh} disabled={checking}>
            <RefreshCw size={12} className={checking ? "animate-spin" : ""} />
            {checking ? "Checking…" : "Check for updates"}
          </Button>
        )}
      </div>
    </div>
  );
}
