import {
  Command,
  Download,
  FolderOpen,
  GitBranch,
  Loader2,
  PanelBottom,
  PanelBottomClose,
  PanelLeft,
  PanelLeftClose,
  PanelRight,
  PanelRightClose,
  PinIcon,
  PinOff,
  Settings,
  SquareTerminal,
} from "lucide-react";
import type { ReactNode } from "react";
import auroraIcon from "/static/aurora-icon.svg";
import { showFileView, showGitView, showTerminalView } from "../../lib/navigation";
import { notifyError } from "../../lib/notify";
import { baseName } from "../../lib/paths";
import { closeAllPopups } from "../../lib/popups";
import { openSettingsWindow } from "../../lib/settings";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useUpdateStore } from "../../stores/useUpdateStore";
import { Button } from "../ui/Button";
import { WindowControls } from "../ui/WindowControls";
import { AccountMenu } from "./AccountMenu";
import { AppMenu } from "./AppMenu";
import { HeaderSearch } from "./HeaderSearch";

interface AppHeaderProps {
  root: string;
  gitRoot: string | null;
  /** Without tabs there is nothing that the buttons could change. */
  hasTabs: boolean;
}

export function AppHeader({ root, gitRoot, hasTabs }: AppHeaderProps) {
  return (
    <header
      id="aurora-app-header"
      data-tauri-drag-region
      className="grid grid-cols-[1fr_minmax(0,400px)_1fr] w-full h-auto z-50 select-none gap-3 shrink-0 pl-3 bg-[#0A0D14] border-b border-white/5"
    >
      <div data-tauri-drag-region className="flex items-center gap-1.5 py-1 shrink-0 self-center">
        {hasTabs && <img src={auroraIcon} alt="" className="w-8 h-8 rounded-[6px] shrink-0 object-cover" />}
        <AppMenu projectName={hasTabs ? baseName(root) : null} />
        {hasTabs && <ViewSwitcher gitRoot={gitRoot} />}
      </div>

      <div data-tauri-drag-region className="flex justify-center min-w-0 self-center">
        <HeaderSearch root={root} />
      </div>

      <div data-tauri-drag-region className="flex items-stretch justify-end gap-0.5 shrink-0 self-stretch">
        <div data-tauri-drag-region className="flex items-center py-1 gap-0.5">
          <UpdateButton />
          {hasTabs && <LayoutButtons />}
          <HeaderButton
            onClick={() => {
              closeAllPopups();
              openSettingsWindow().catch(notifyError);
            }}
            title="Settings"
          >
            <Settings size={14} />
          </HeaderButton>
          <AccountMenu />
        </div>
        <div data-tauri-no-drag className="flex h-full items-center shrink-0">
          <WindowControls />
        </div>
      </div>
    </header>
  );
}

function ViewSwitcher({ gitRoot }: { gitRoot: string | null }) {
  const viewMode = useAppShellStore((state) => state.viewMode);
  const isGitTabActive = useSessionStore(
    (state) => state.tabs.find((tab) => tab.id === state.activeTabId)?.type === "git",
  );

  return (
    <>
      <div
        data-tauri-no-drag
        className="flex items-center gap-0.5 ml-1 p-0.5 rounded-[12px] bg-white/[0.03] border border-white/5"
      >
        <ViewButton active={viewMode === "terminal"} onClick={() => void showTerminalView()} title="Terminal View">
          <SquareTerminal size={13} />
        </ViewButton>
        <ViewButton active={viewMode === "file"} onClick={showFileView} title="Workspace View">
          <FolderOpen size={13} />
        </ViewButton>
        <ViewButton
          active={viewMode === "agent"}
          onClick={() => useAppShellStore.getState().setViewMode("agent")}
          title="Agent View"
        >
          <Command size={13} />
        </ViewButton>
      </div>
      {gitRoot && (
        <HeaderButton
          onClick={() => showGitView(gitRoot)}
          title="Open Git View"
          active={isGitTabActive && viewMode === "file"}
        >
          <GitBranch size={14} />
        </HeaderButton>
      )}
    </>
  );
}

function LayoutButtons() {
  const { sidebarCollapsed, showAiBar, chatInputOpen, fileChatInputOpen, tabBarVisible, viewMode } = useAppShellStore();
  const { toggleSidebarCollapsed, setShowAiBar, toggleChatInputOpen, toggleFileChatInputOpen, toggleTabBarVisible } =
    useAppShellStore.getState();
  const isTerminal = viewMode === "terminal";
  const isInputOpen = isTerminal ? chatInputOpen : fileChatInputOpen;

  return (
    <>
      <HeaderButton onClick={toggleSidebarCollapsed} title={sidebarCollapsed ? "Show Sidebar" : "Hide Sidebar"}>
        {sidebarCollapsed ? <PanelLeft size={14} /> : <PanelLeftClose size={14} />}
      </HeaderButton>
      <HeaderButton onClick={() => setShowAiBar(!showAiBar)} title={showAiBar ? "Hide Agent Panel" : "Show Agent Panel"}>
        {showAiBar ? <PanelRightClose size={14} /> : <PanelRight size={14} />}
      </HeaderButton>
      {viewMode !== "agent" && (
        <>
          <HeaderButton
            onClick={isTerminal ? toggleChatInputOpen : toggleFileChatInputOpen}
            title={isInputOpen ? "Hide Chat Input" : "Show Chat Input"}
          >
            {isInputOpen ? <PanelBottomClose size={14} /> : <PanelBottom size={14} />}
          </HeaderButton>
          <Separator />
          <HeaderButton
            onClick={toggleTabBarVisible}
            title={tabBarVisible ? "Hide Tab Bar" : "Show Tab Bar"}
            active={!tabBarVisible}
          >
            {tabBarVisible ? <PinIcon size={13} /> : <PinOff size={13} />}
          </HeaderButton>
        </>
      )}
      <Separator />
    </>
  );
}

function UpdateButton() {
  const { info, installing, install } = useUpdateStore();
  if (!info?.available) return null;
  return (
    <Button
      variant="primary"
      size="sm"
      data-tauri-no-drag
      disabled={installing}
      className="shrink-0"
      title={installing ? "Installing update…" : `Update available - install v${info.latest_version}`}
      onClick={install}
    >
      {installing ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
      {installing ? "Installing…" : "Update"}
    </Button>
  );
}

function Separator() {
  return <div className="w-px h-5 mx-1 bg-white/[0.06]" />;
}

interface HeaderButtonProps {
  children: ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
}

function ViewButton({ children, active = false, onClick, title }: HeaderButtonProps) {
  return (
    <button
      data-tauri-no-drag
      onClick={onClick}
      title={title}
      className={`p-2 rounded-[9px] transition-all cursor-pointer border ${
        active
          ? "bg-[rgba(79,140,255,0.12)] text-[#4F8CFF] border-[rgba(79,140,255,0.20)]"
          : "text-[rgba(232,234,240,0.4)] border-transparent hover:bg-white/5 hover:text-[rgba(232,234,240,0.7)]"
      }`}
    >
      {children}
    </button>
  );
}

function HeaderButton({ children, onClick, title, active = false }: HeaderButtonProps) {
  return (
    <button
      type="button"
      data-tauri-no-drag
      title={title}
      onClick={onClick}
      className={`p-2 rounded-[10px] transition-colors cursor-pointer ${
        active
          ? "bg-[rgba(79,140,255,0.10)] text-[#4F8CFF]"
          : "text-[rgba(232,234,240,0.45)] hover:bg-white/5 hover:text-[#E8EAF0]"
      }`}
    >
      {children}
    </button>
  );
}
