import { type RefObject, useEffect } from "react";
import { notifyError } from "../lib/notify";
import { isGlobalAppShortcut, mapKeyToPtyData } from "../lib/terminal/keymap";
import { type TerminalScreen, writeToShell } from "../lib/terminal/screen";

const CONTROLS =
  'input, textarea, select, button, a, .cm-editor, [contenteditable="true"], [role="button"], [role="textbox"], [role="combobox"], [role="searchbox"]';

/**
 * Sends keys to the program that runs, also when the focus is somewhere else in
 * the app. xterm sends most keys itself, but it writes Enter with any modifier
 * as a plain Enter.
 */
export function useTerminalKeys(sessionId: string, screenRef: RefObject<TerminalScreen | null>, isEnabled: boolean) {
  useEffect(() => {
    if (!isEnabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const screen = screenRef.current;
      const focused = document.activeElement;
      if (!screen || !focused) return;

      if (focused.classList.contains("xterm-helper-textarea")) {
        const hasModifier = event.ctrlKey || event.shiftKey || event.altKey || event.metaKey;
        if (event.key !== "Enter" || !hasModifier) return;
      } else if (focused.closest(CONTROLS)) {
        return;
      }
      if (isGlobalAppShortcut(event)) return;

      const isPaste = (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "v";
      const data = isPaste ? null : mapKeyToPtyData(event, screen.keyboardMode());
      if (!isPaste && !data) return;

      event.preventDefault();
      event.stopPropagation();
      screen.term.focus();
      if (data) writeToShell(sessionId, data);
      else navigator.clipboard.readText().then((text) => screen.term.paste(text)).catch(notifyError);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [sessionId, screenRef, isEnabled]);
}
