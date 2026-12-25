import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * Calls `onEvent` for each Tauri event that is sent to this window or to all
 * windows. The plain `listen()` also receives what is meant for other windows.
 */
export function useTauriEvent<Payload>(name: string, onEvent: (payload: Payload) => void) {
  const latestHandler = useRef(onEvent);
  useEffect(() => {
    latestHandler.current = onEvent;
  });

  useEffect(() => {
    const listening = getCurrentWindow().listen<Payload>(name, (event) =>
      latestHandler.current(event.payload),
    );
    // Through the promise, because the component can unmount before it settles.
    return () => {
      listening.then((stop) => stop()).catch(console.error);
    };
  }, [name]);
}
