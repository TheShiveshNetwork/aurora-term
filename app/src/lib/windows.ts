import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { notifyError } from "./notify";

/** Only the main window restores and saves what is open. */
export function isMainWindow(): boolean {
  return getCurrentWindow().label === "main";
}

export function openNewWindow() {
  const created = new WebviewWindow(`aurora_${Date.now()}`, {
    title: "Aurora Terminal",
    url: "/",
    width: 1024,
    height: 768,
    minWidth: 800,
    minHeight: 500,
    decorations: false,
  });
  void created.once<string>("tauri://error", ({ payload }) => notifyError(payload));
}

interface ChildWindow {
  title: string;
  url: string;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
}

/** Brings the window with this label to the front. Resolves to false when there is none. */
export async function focusWindow(label: string): Promise<boolean> {
  const existing = await WebviewWindow.getByLabel(label);
  if (!existing) return false;
  await existing.show();
  await existing.setFocus();
  return true;
}

/** Opens a window in the middle of this one. */
export async function openChildWindow(label: string, options: ChildWindow) {
  const parent = getCurrentWindow();
  const [position, size] = await Promise.all([parent.outerPosition(), parent.outerSize()]);
  const scale = window.devicePixelRatio || 1;

  const created = new WebviewWindow(label, {
    ...options,
    decorations: false,
    x: Math.round(position.x / scale + (size.width / scale - options.width) / 2),
    y: Math.round(position.y / scale + (size.height / scale - options.height) / 2),
    visible: false,
  });
  void created.once<string>("tauri://error", ({ payload }) => notifyError(payload));
  void created.once("tauri://created", () => {
    focusWindow(label).catch(notifyError);
  });
}
