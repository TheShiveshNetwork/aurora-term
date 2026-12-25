import { useMemo } from "react";
import { useSessionStore } from "../../stores/useSessionStore";

/** All tabs in the order in which they are shown: pinned ones come first. */
export function useOpenTabs() {
  const tabs = useSessionStore((state) => state.tabs);
  return useMemo(() => [...tabs.filter((tab) => tab.pinned), ...tabs.filter((tab) => !tab.pinned)], [tabs]);
}
