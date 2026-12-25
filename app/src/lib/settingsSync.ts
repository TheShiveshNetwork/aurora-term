import { useSettingsStore } from "../stores/useSettingsStore";
import { applyAppConfig } from "./appConfig";
import { downloadSettings, uploadSettings as upload } from "./cloud";
import { config } from "./ipc";

async function markSynced() {
  const saved = await config.get();
  await config.saveGlobal({ ...saved, cloud: { ...saved.cloud, synced: true } });
  useSettingsStore.setState({ cloudSynced: true });
}

/** Replaces the settings in the cloud with the ones of this device. */
export async function uploadSettings() {
  await upload(await config.get());
  await markSynced();
}

/** Replaces the settings of this device. Resolves to false when the cloud has none. */
export async function restoreSettings(): Promise<boolean> {
  const remote = await downloadSettings();
  if (!remote?.payload) return false;
  await config.saveDownloaded(remote.payload);
  applyAppConfig(await config.get());
  await markSynced();
  return true;
}
