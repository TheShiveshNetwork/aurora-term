import { SquareTerminal } from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useTerminalKeys } from "../../hooks/useTerminalKeys";
import { pty } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";
import { closeAllPopups } from "../../lib/popups";
import { getDefaultShellLaunch } from "../../lib/shell";
import { createTerminalScreen, drawWithGpu, type TerminalScreen } from "../../lib/terminal/screen";
import { workspaceDirectory } from "../../lib/workspace";
import { buildXtermTheme } from "../../lib/xtermTheme";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useSettingsStore } from "../../stores/useSettingsStore";

function focusCommandInput(sessionId: string) {
  window.dispatchEvent(new CustomEvent("aurora-focus-terminal-input", { detail: { sessionId } }));
}

interface TerminalPaneProps {
  sessionId: string;
  isVisible: boolean;
}

export function TerminalPane({ sessionId, isVisible }: TerminalPaneProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<TerminalScreen | null>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);

  const fontSize = useSettingsStore((state) => state.fontSize);
  const theme = useSettingsStore((state) => state.theme);
  const hasRunningBlock = useBlockStore((state) => Boolean(state.runningBlockId[sessionId]));
  const isBusy = useSessionStore((state) => state.sessionBusy[sessionId] ?? false);
  const isAlternate = useSessionStore((state) => state.alternateBufferActive[sessionId] ?? false);
  const isRunning = hasRunningBlock || isBusy || isAlternate;

  useEffect(() => {
    if (!elementRef.current) return;
    const screen = createTerminalScreen(sessionId, elementRef.current);
    screenRef.current = screen;

    const handleExit = (event: Event) => setExitCode((event as CustomEvent<number>).detail);
    window.addEventListener(`pty-session-exit:${sessionId}`, handleExit);
    return () => {
      window.removeEventListener(`pty-session-exit:${sessionId}`, handleExit);
      screenRef.current = null;
      screen.dispose();
    };
  }, [sessionId]);

  // Browsers allow only a few WebGL contexts, so hidden terminals give theirs back.
  useEffect(() => {
    if (isVisible && screenRef.current) return drawWithGpu(screenRef.current.term);
  }, [isVisible, sessionId]);

  useEffect(() => {
    if (screenRef.current) screenRef.current.term.options.fontSize = fontSize;
  }, [fontSize]);

  useEffect(() => {
    if (screenRef.current) screenRef.current.term.options.theme = buildXtermTheme();
  }, [theme]);

  useEffect(() => {
    const term = screenRef.current?.term;
    if (!term) return;
    term.options.disableStdin = !isRunning;
    if (isRunning && isVisible) term.focus();
  }, [isRunning, isVisible]);

  useTerminalKeys(sessionId, screenRef, isRunning && isVisible);

  const restart = async () => {
    const shellState = useAppShellStore.getState();
    const cwd = shellState.sessionCwds[sessionId] || workspaceDirectory();
    const { shell, args, env } = getDefaultShellLaunch();
    screenRef.current?.reset();
    useBlockStore.getState().clearBlocks(sessionId);
    shellState.clearSessionInteracted(sessionId);
    try {
      await pty.spawn(shell, args, env, cwd || undefined, sessionId);
      // The terminal has its size already, so it would not report it again.
      const term = screenRef.current?.term;
      if (term) await pty.resize(sessionId, term.cols, term.rows);
      setExitCode(null);
      focusCommandInput(sessionId);
    } catch (error) {
      notifyError(error);
    }
  };

  const openContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    closeAllPopups();
    useAppShellStore.getState().setContextMenu({
      x: event.clientX,
      y: event.clientY,
      selectedText: screenRef.current?.term.getSelection(),
      source: "terminal",
    });
  };

  return (
    <div
      onKeyDownCapture={() => {
        if (!isRunning) focusCommandInput(sessionId);
      }}
      onPointerDown={() => {
        if (isRunning) screenRef.current?.term.focus();
      }}
      onContextMenu={openContextMenu}
      className={`relative flex-col h-full w-full isolate [contain:layout_size_style] ${isVisible ? "flex" : "hidden"}`}
    >
      <div className="flex-1 w-full relative select-none bg-transparent overflow-hidden">
        <div ref={elementRef} className="w-full h-full mb-2" />
      </div>

      {exitCode !== null && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/60 backdrop-blur-md z-30 animate-in fade-in duration-200">
          <div className="bg-surface border border-outline-variant/30 rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-400">
              <SquareTerminal size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-on-surface">Terminal Session Terminated</h3>
              <p className="text-xs text-on-surface-variant/70 mt-1 leading-relaxed">
                The background shell process exited or crashed (exit code {exitCode}).
              </p>
            </div>
            <button
              onClick={restart}
              className="py-2 px-4 rounded-xl bg-primary text-on-primary font-semibold text-xs cursor-pointer hover:opacity-90 active:scale-[0.98] transition-all shadow-md shadow-primary/10"
            >
              Restart Session
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
