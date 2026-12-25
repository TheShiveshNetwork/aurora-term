import type { Tab } from "@aurora/types";
import { Copy, Cpu, Folder, GitBranch, Loader2, Wifi, WifiOff } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useCopyWithFeedback } from "../../hooks/useCopyWithFeedback";
import { useGitChanges } from "../../hooks/useGitChanges";
import { system } from "../../lib/ipc";
import { baseName, isWithin, relativePath } from "../../lib/paths";
import { useAgentStatusStore } from "../../stores/useAgentStatusStore";
import { useAIStore } from "../../stores/useAIStore";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useLoaderStore } from "../../stores/useLoaderStore";
import { useSessionStore } from "../../stores/useSessionStore";

const MEMORY_INTERVAL_MS = 30_000;
const MAX_PATH_LENGTH = 60;
const WINDOW_MARGIN = 8;

function formatMemory(megabytes: number): string {
  return megabytes >= 1024 ? `${(megabytes / 1024).toFixed(1)} GB` : `${megabytes} MB`;
}

interface StatusBarProps {
  root: string;
  hasTabs: boolean;
}

export function StatusBar({ root, hasTabs }: StatusBarProps) {
  const isLoading = useLoaderStore((state) => state.count > 0);
  return (
    <footer
      id="aurora-status-bar"
      className="flex justify-between items-center px-4 h-7 w-full z-50 select-none text-[11px] font-medium shrink-0 bg-[#0A0D14] border-t border-white/5"
    >
      <div className="flex items-center gap-4 min-w-0">{hasTabs && <Location root={root} />}</div>
      <div className="flex items-center gap-4">
        {isLoading && <Loader2 size={11} className="animate-spin" aria-label="Loading" />}
        <Memory />
        <Connection />
      </div>
    </footer>
  );
}

/** The branch, folder and file of the active tab. */
function Location({ root }: { root: string }) {
  const tab = useSessionStore((state) => state.tabs.find((candidate) => candidate.id === state.activeTabId));
  const sessionCwd = useAppShellStore((state) => (tab ? state.sessionCwds[tab.id] : undefined));
  const isFileView = useAppShellStore((state) => state.viewMode === "file");
  const cwd = sessionCwd || root;
  const branch = useBranch(cwd);
  if (!cwd) return null;

  return (
    <>
      {branch && (
        <>
          <Copyable text={branch} icon={<GitBranch size={11} />} className="text-[#3DDC84]">
            <GitBranch size={11} className="opacity-70" />
            {branch}
          </Copyable>
          <span className="text-white/15">|</span>
        </>
      )}
      <div className="flex items-center min-w-0">
        <Folder size={11} className="shrink-0 mr-1 text-[rgba(232,234,240,0.4)]" />
        <FolderAndFile cwd={cwd} filePath={isFileView ? shownFile(tab) : undefined} />
      </div>
    </>
  );
}

function shownFile(tab: Tab | undefined): string | undefined {
  return tab?.type === "file" ? tab.filePath : undefined;
}

function FolderAndFile({ cwd, filePath }: { cwd: string; filePath?: string }) {
  const isInFolder = filePath !== undefined && isWithin(filePath, cwd);
  return (
    <>
      {(!filePath || isInFolder) && (
        <Copyable text={cwd} icon={<Folder size={11} />}>
          {baseName(cwd)}
        </Copyable>
      )}
      {isInFolder && <span>/</span>}
      {filePath && <Copyable text={filePath}>{shorten(relativePath(filePath, cwd))}</Copyable>}
    </>
  );
}

function shorten(path: string): string {
  return path.length > MAX_PATH_LENGTH ? `.../${baseName(path)}` : path;
}

function useBranch(cwd: string): string | null {
  const [branch, setBranch] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    // Not every folder is in a repository.
    const current = cwd ? await system.gitCurrentBranch(cwd).catch(() => null) : null;
    if (request === latestRequest.current) setBranch(current);
  }, [cwd]);

  useEffect(() => {
    void load();
    return () => {
      latestRequest.current++;
    };
  }, [load]);
  useGitChanges(cwd, (type) => {
    if (type === "refs") void load();
  });

  return branch;
}

function Memory() {
  const [memory, setMemory] = useState<{ used: number; total: number } | null>(null);

  useEffect(() => {
    const load = () => {
      if (document.visibilityState !== "visible") return;
      system
        .getSystemInfo()
        .then((info) => setMemory({ used: info.ram_used_mb, total: info.ram_total_mb }))
        .catch((error) => console.warn("Failed to read the memory usage:", error));
    };
    load();
    const timer = setInterval(load, MEMORY_INTERVAL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  if (!memory) return null;
  const used = formatMemory(memory.used);
  const total = formatMemory(memory.total);
  return (
    <WithDetails details={`RAM: ${used} used / ${total} total`}>
      <Cpu size={11} className="text-[rgba(232,234,240,0.35)]" />
      {used} / {total}
    </WithDetails>
  );
}

function subscribeToNetwork(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Whether a prompt could be answered now. */
function Connection() {
  const isOnline = useSyncExternalStore(subscribeToNetwork, () => navigator.onLine);
  const isAgentRunning = useAgentStatusStore((state) => state.isAgentRunning);
  const provider = useAIStore((state) => state.activeProvider);
  const isConfigured = useAIStore((state) => provider === "ollama" || state.providers[provider].hasApiKey);

  const problem = !isOnline
    ? "No network connection"
    : !isAgentRunning
      ? "Aurora agent is not running"
      : !isConfigured
        ? `Provider "${provider}" is not connected`
        : null;
  return (
    <WithDetails details={problem ?? `Connected to ${provider}`}>
      {problem ? (
        <WifiOff size={11} className="text-[rgba(255,76,76,0.9)]" />
      ) : (
        <Wifi size={11} className="text-[rgba(61,220,132,0.7)]" />
      )}
    </WithDetails>
  );
}

interface CopyableProps {
  text: string;
  icon?: ReactNode;
  className?: string;
  children: ReactNode;
}

function Copyable({ text, icon, className = "", children }: CopyableProps) {
  const { copied, handleCopy } = useCopyWithFeedback(1500);
  return (
    <WithDetails
      details={
        <>
          {icon}
          <span className="max-w-[360px] truncate">{text}</span>
          {copied ? (
            <span className="text-[9px] shrink-0 text-[#3DDC84]">Copied!</span>
          ) : (
            <Copy size={11} className="shrink-0 opacity-50" />
          )}
        </>
      }
    >
      <button
        type="button"
        onClick={() => void handleCopy(text)}
        className={`flex items-center gap-1.5 cursor-pointer hover:underline whitespace-nowrap ${className}`}
      >
        {children}
      </button>
    </WithDetails>
  );
}

function WithDetails({ details, children }: { details: ReactNode; children: ReactNode }) {
  const [isShown, setIsShown] = useState(false);

  /** Moves the details into the window when they would be cut off. */
  const keepInWindow = (element: HTMLDivElement | null) => {
    if (!element) return;
    element.style.translate = "-50%";
    const { left, right } = element.getBoundingClientRect();
    const overlap = Math.min(0, window.innerWidth - WINDOW_MARGIN - right) || Math.max(0, WINDOW_MARGIN - left);
    element.style.translate = `calc(-50% + ${overlap}px)`;
  };

  return (
    <div
      className="relative flex items-center gap-1.5"
      onMouseEnter={() => setIsShown(true)}
      onMouseLeave={() => setIsShown(false)}
    >
      {children}
      {isShown && (
        <div
          ref={keepInWindow}
          className="absolute bottom-full left-1/2 mb-1.5 px-3 py-2 z-[100] whitespace-nowrap flex items-center gap-2 text-[10px] text-[rgba(232,234,240,0.7)] bg-[rgba(19,26,36,0.88)] backdrop-blur-[10px] border border-white/[0.08] rounded-[10px] shadow-[0_8px_24px_rgba(0,0,0,0.45)] pointer-events-none"
        >
          {details}
        </div>
      )}
    </div>
  );
}
