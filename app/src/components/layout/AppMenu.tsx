import { Command, ExternalLink, FileText, FolderOpen, Menu, Plus, Settings, SplitSquareHorizontal, SquareTerminal } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ReactNode } from "react";
import { getEffectiveKeybinding, type KeybindingId } from "../../lib/keybindings";
import { chooseFile, chooseFolder } from "../../lib/navigation";
import { notifyError } from "../../lib/notify";
import { closeAllPopups } from "../../lib/popups";
import { openSettingsWindow } from "../../lib/settings";
import { closeTabs, openTerminal } from "../../lib/tabs";
import { openNewWindow } from "../../lib/windows";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { MenuView, MenuViewItem, MenuViewSeparator } from "../ui/MenuView";

function closeActiveTab() {
  const { activeTabId } = useSessionStore.getState();
  if (activeTabId) closeTabs([activeTabId]);
}

function closeOtherTabs() {
  const { tabs, activeTabId } = useSessionStore.getState();
  closeTabs(tabs.filter((tab) => tab.id !== activeTabId).map((tab) => tab.id));
}

/** The main menu. Its button shows the name of the project, or an icon without one. */
export function AppMenu({ projectName }: { projectName: string | null }) {
  const isOpen = useAppShellStore((state) => state.showMenuDropdown);
  const overrides = useSettingsStore((state) => state.keybindingOverrides);
  const setOpen = (open: boolean) => {
    closeAllPopups();
    useAppShellStore.getState().setShowMenuDropdown(open);
  };

  const item = (
    label: string,
    icon: ReactNode,
    action: () => void,
    { shortcut, ...options }: { shortcut?: KeybindingId; disabled?: boolean; danger?: boolean } = {},
  ) => (
    <MenuViewItem
      icon={icon}
      onClick={() => {
        setOpen(false);
        action();
      }}
      shortcut={shortcut && getEffectiveKeybinding(shortcut, overrides)}
      {...options}
    >
      {label}
    </MenuViewItem>
  );
  const disabled = projectName === null;

  return (
    <div className="relative">
      <button
        data-tauri-no-drag
        data-app-menu
        onClick={(event) => {
          event.stopPropagation();
          setOpen(!isOpen);
        }}
        className={`flex items-center gap-1.5 h-8 rounded-[10px] cursor-pointer select-none transition-colors border hover:bg-white/[0.07] ${
          isOpen ? "bg-white/[0.07] border-[rgba(79,140,255,0.20)]" : "bg-white/[0.04] border-white/[0.07]"
        } ${projectName === null ? "w-8 my-1 justify-center" : "px-2.5"}`}
        title="Aurora Menu"
      >
        {projectName === null ? (
          <Menu size={16} className="text-[rgba(232,234,240,0.6)]" />
        ) : (
          <>
            <span className="text-[13px] font-semibold text-[rgba(232,234,240,0.85)]">{projectName}</span>
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className="text-[rgba(232,234,240,0.35)]">
              <path d="M2.5 3.5L5 6.5L7.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </>
        )}
      </button>

      <MenuView
        open={isOpen}
        onClose={() => setOpen(false)}
        triggerSelector="[data-app-menu]"
        className="absolute left-0 mt-1.5 w-60 z-[999]"
      >
        {item("Open Folder", <FolderOpen size={13} />, () => void chooseFolder(), { shortcut: "open-folder" })}
        {item("Open File", <FileText size={13} />, () => void chooseFile(), { shortcut: "open-file" })}
        <MenuViewSeparator />
        {item("New Window", <Plus size={13} />, openNewWindow, { shortcut: "new-window" })}
        {item("New Tab", <SquareTerminal size={13} />, () => void openTerminal(), {
          shortcut: "new-terminal-tab",
          disabled,
        })}
        <MenuViewSeparator />
        {item("Close Tab", <SplitSquareHorizontal size={13} />, closeActiveTab, { shortcut: "close-tab", disabled })}
        {item("Close Other Tabs", <SplitSquareHorizontal size={13} />, closeOtherTabs, { disabled })}
        <MenuViewSeparator />
        {item(
          "Command Palette",
          <Command size={13} />,
          () => window.dispatchEvent(new CustomEvent("focus-search-bar")),
          { shortcut: "command-palette" },
        )}
        {item("Open Settings", <Settings size={13} />, () => void openSettingsWindow().catch(notifyError), {
          shortcut: "open-settings",
        })}
        <MenuViewSeparator />
        {item("Exit", <ExternalLink size={13} />, () => void getCurrentWindow().close().catch(notifyError), {
          danger: true,
        })}
      </MenuView>
    </div>
  );
}
