import { useEffect } from "react";
import { availableMonitors, getCurrentWindow, PhysicalPosition } from "@tauri-apps/api/window";

/** How much of the window stays on a screen, so that the user can grab it, in CSS pixels. */
const VISIBLE_PX = 100;
const HIDDEN_ABOVE_PX = 20;

async function clampToMonitors() {
  const appWindow = getCurrentWindow();
  const [position, size, monitors] = await Promise.all([
    appWindow.outerPosition(),
    appWindow.outerSize(),
    availableMonitors(),
  ]);
  // Windows moves minimized windows far away.
  if (monitors.length === 0 || (await appWindow.isMinimized())) return;

  const scale = window.devicePixelRatio || 1;
  const visible = VISIBLE_PX * scale;
  const left = Math.min(...monitors.map((monitor) => monitor.position.x));
  const top = Math.min(...monitors.map((monitor) => monitor.position.y));
  const right = Math.max(...monitors.map((monitor) => monitor.position.x + monitor.size.width));
  const bottom = Math.max(...monitors.map((monitor) => monitor.position.y + monitor.size.height));

  const x = Math.min(Math.max(position.x, left + visible - size.width), right - visible);
  const y = Math.min(Math.max(position.y, top - HIDDEN_ABOVE_PX * scale), bottom - visible);
  if (x !== position.x || y !== position.y) {
    await appWindow.setPosition(new PhysicalPosition(Math.round(x), Math.round(y)));
  }
}

/** Keeps a part of the window on the screen. The window has no title bar of the OS for that. */
export function useWindowClamp() {
  useEffect(() => {
    let isClamping = false;
    const clamp = async () => {
      if (isClamping) return;
      isClamping = true;
      try {
        await clampToMonitors();
      } catch (error) {
        console.warn("Failed to keep the window on the screen:", error);
      }
      isClamping = false;
    };

    void clamp();
    const unlisten = getCurrentWindow().onMoved(clamp);
    return () => {
      unlisten.then((stop) => stop()).catch(console.warn);
    };
  }, []);
}
