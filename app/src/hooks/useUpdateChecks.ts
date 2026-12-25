import { useEffect } from "react";
import { useSettingsStore } from "../stores/useSettingsStore";
import { useUpdateStore } from "../stores/useUpdateStore";

/** Looks for new versions of the app as often as the settings say. */
export function useUpdateChecks() {
  const isEnabled = useSettingsStore((state) => state.updatesEnabled);
  const intervalHours = useSettingsStore((state) => state.updateCheckHours);

  useEffect(() => {
    if (!isEnabled) {
      useUpdateStore.setState({ info: null });
      return;
    }
    return useUpdateStore.getState().start(intervalHours);
  }, [isEnabled, intervalHours]);
}
