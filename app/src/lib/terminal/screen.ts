import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { Terminal } from "@xterm/xterm";
import { useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { pty, system } from "../ipc";
import { notifyError } from "../notify";
import { buildXtermTheme } from "../xtermTheme";
import type { KbMode } from "./keymap";
import { createOutputWriter } from "./output";

/** Quick resizes one after another can block the ConPTY of Windows. */
const RESIZE_DELAY_MS = 100;
const CLEAR_SCREEN = "\x1b[3J\x1b[H\x1b[2J";
const LEAVE_ALTERNATE_BUFFER = "\x1b[?1049l";
const MOUSE_TRACKING_OFF = "\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1004l\x1b[?1006l";

/** Private modes with which a program asks for a keyboard protocol. */
const KEYBOARD_MODES: Record<number, KbMode> = { 1036: "csi-u", 9001: "kitty" };

export interface TerminalScreen {
  term: Terminal;
  /** How the program that runs expects Enter with modifiers. */
  keyboardMode: () => KbMode;
  /** Empties the screen for a new shell. */
  reset: () => void;
  dispose: () => void;
}

export function acceptsInput(sessionId: string): boolean {
  const { sessionBusy, alternateBufferActive } = useSessionStore.getState();
  return Boolean(
    sessionBusy[sessionId] || alternateBufferActive[sessionId] || useBlockStore.getState().runningBlockId[sessionId],
  );
}

export function writeToShell(sessionId: string, data: string) {
  pty.write(sessionId, data).catch((error) => console.warn("Failed to write to the shell:", error));
}

/** Lets the GPU draw a terminal until the returned function is called. */
export function drawWithGpu(term: Terminal): () => void {
  try {
    const webgl = new WebglAddon();
    webgl.onContextLoss(() => webgl.dispose());
    term.loadAddon(webgl);
    return () => webgl.dispose();
  } catch (error) {
    console.warn("The terminal is drawn without the GPU:", error);
    return () => {};
  }
}

/** Shows the output of a session in `element`. Input comes from the command bar. */
export function createTerminalScreen(sessionId: string, element: HTMLElement): TerminalScreen {
  const term = new Terminal({
    allowProposedApi: true,
    allowTransparency: true,
    scrollback: 10000,
    cursorBlink: false,
    cursorStyle: "bar",
    cursorInactiveStyle: "none",
    cursorWidth: 1,
    fontSize: useSettingsStore.getState().fontSize,
    theme: buildXtermTheme(),
    disableStdin: true,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(
    // A click without a modifier selects text.
    new WebLinksAddon((event, url) => {
      if (event.ctrlKey || event.metaKey) system.openExternalUrl(url).catch(notifyError);
    }),
  );
  term.open(element);

  let keyboardMode: KbMode = "legacy";
  const followKeyboardMode = (final: "h" | "l") =>
    term.parser.registerCsiHandler({ prefix: "?", final }, (params) => {
      for (const param of params) {
        const mode = typeof param === "number" ? KEYBOARD_MODES[param] : undefined;
        if (mode) keyboardMode = final === "h" ? mode : "legacy";
      }
      // xterm handles the modes too.
      return false;
    });
  followKeyboardMode("h");
  followKeyboardMode("l");

  term.onData((data) => {
    if (acceptsInput(sessionId)) writeToShell(sessionId, data);
  });

  term.buffer.onBufferChange((buffer) => {
    const isAlternate = buffer.type === "alternate";
    useSessionStore.getState().setAlternateBufferActive(sessionId, isAlternate);
    // Some programs leave the mouse to themselves when they end, and then
    // neither scrolling nor selecting works.
    if (!isAlternate) term.write(MOUSE_TRACKING_OFF);
  });

  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  term.onResize(({ cols, rows }) => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      pty.resize(sessionId, cols, rows).catch((error) => console.warn("Failed to resize the shell:", error));
    }, RESIZE_DELAY_MS);
  });

  let resizeFrame = 0;
  const resizeObserver = new ResizeObserver(() => {
    resizeFrame ||= requestAnimationFrame(() => {
      resizeFrame = 0;
      // It has no size while its tab is hidden.
      if (element.clientWidth > 0 && element.clientHeight > 0) fit.fit();
    });
  });
  resizeObserver.observe(element);

  const output = createOutputWriter({
    write: (data) => term.write(data),
    isRaw: () => term.buffer.active.type === "alternate",
  });

  const listeners = new AbortController();
  const listen = (event: string, handler: (detail: unknown) => void) =>
    window.addEventListener(event, (e) => handler((e as CustomEvent<unknown>).detail), { signal: listeners.signal });
  const listenForThis = (event: string, handler: () => void) =>
    listen(event, (detail) => {
      if ((detail as { sessionId: string }).sessionId === sessionId) handler();
    });

  listen(`pty-session-data:${sessionId}`, (data) => output.push(data as string));
  listen(`pty-session-exit:${sessionId}`, (exitCode) => {
    if (term.buffer.active.type === "alternate") term.write(LEAVE_ALTERNATE_BUFFER);
    term.write(`\r\n\x1b[1;31m[Process completed (exit code ${exitCode})]\x1b[0m\r\n`);
  });
  listen(`pty-command-run:${sessionId}`, () => {
    term.options.disableStdin = false;
    term.focus();
    term.scrollToBottom();
  });
  listenForThis("terminal-clear", () => {
    term.clear();
    term.write(CLEAR_SCREEN);
    output.expectClear();
  });
  listenForThis("terminal-copy", () => {
    const selection = term.getSelection();
    if (selection) navigator.clipboard.writeText(selection).catch(notifyError);
  });

  return {
    term,
    keyboardMode: () => keyboardMode,
    reset() {
      term.write(LEAVE_ALTERNATE_BUFFER);
      term.clear();
      term.write(CLEAR_SCREEN);
    },
    dispose() {
      listeners.abort();
      resizeObserver.disconnect();
      cancelAnimationFrame(resizeFrame);
      clearTimeout(resizeTimer);
      output.dispose();
      term.dispose();
    },
  };
}
