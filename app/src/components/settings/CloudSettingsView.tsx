import { ArrowUpFromLine, Check, Undo2 } from "lucide-react";
import { useAccount } from "../../hooks/useAccount";
import { restoreSettings, uploadSettings } from "../../lib/settingsSync";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { Button } from "../ui/Button";
import { ToggleSwitch } from "../ui/ToggleSwitch";
import { ErrorText, FieldRow, SectionTitle, useSettings } from "./SettingsShared";

async function revertToCloud() {
  if (!(await restoreSettings())) throw new Error("No settings saved in the cloud yet.");
}

export default function CloudSettingsView() {
  const { draft, updateDraft } = useSettings();
  const isSynced = useSettingsStore((state) => state.cloudSynced);
  const { isSignedIn, isBusy, error, run } = useAccount();
  const isDisabled = isBusy || !isSignedIn || isSynced;

  return (
    <div className="space-y-5">
      <SectionTitle>Cloud</SectionTitle>

      <div id="setting-cloud-sync" className="space-y-2">
        <FieldRow label="Sync">
          {isSignedIn && isSynced && (
            <div className="flex items-center gap-2 text-xs text-[rgba(90,200,150,0.7)]">
              <Check size={14} />
              Up to date with the cloud
            </div>
          )}
        </FieldRow>
        <p className="text-[11px] text-[rgba(232,234,240,0.3)]">
          Upload your local config to the cloud, or Revert to discard local changes and restore the settings saved in
          the cloud
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={isDisabled} onClick={() => run(uploadSettings)}>
            <ArrowUpFromLine size={12} /> Update
          </Button>
          <Button variant="secondary" size="sm" disabled={isDisabled} onClick={() => run(revertToCloud)}>
            <Undo2 size={12} /> Revert
          </Button>
        </div>
        {!isSignedIn && <p className="text-[11px] text-[rgba(232,234,240,0.3)]">Sign in to sync settings</p>}
      </div>

      <div id="setting-updates-enabled">
        <FieldRow label="Check for Updates" description="Notify when a new Aurora release is published on GitHub">
          <ToggleSwitch
            checked={draft.config.updates.enabled}
            onChange={(enabled) => updateDraft((d) => { d.config.updates.enabled = enabled; })}
          />
        </FieldRow>
      </div>
      <ErrorText text={error} />
    </div>
  );
}
