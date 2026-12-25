import type { Tab } from "@aurora/types";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Edit3, ExternalLink, Pin, Trash2, X, XCircle } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useState } from "react";
import { notifyError } from "../../lib/notify";
import { relativePath } from "../../lib/paths";
import { closeAllPopups, onClosePopups } from "../../lib/popups";
import { closeTabs } from "../../lib/tabs";
import { workspaceDirectory } from "../../lib/workspace";
import { useSessionStore } from "../../stores/useSessionStore";
import { MenuView, MenuViewItem, MenuViewSeparator } from "../ui/MenuView";
import { RenameTabDialog } from "./RenameTabDialog";
import { TabIcon } from "./TabIcon";
import { useOpenTabs } from "./useOpenTabs";

interface UseTabMenuOptions {
  /** A row shows the terminals or the other tabs, so its menu closes only the same kind. */
  layout: "row" | "column";
}

/** The context menu that all lists of tabs have. `menu` has to be rendered by the list. */
export function useTabMenu({ layout }: UseTabMenuOptions): {
  openMenu: (event: MouseEvent, tab: Tab) => void;
  menu: ReactNode;
} {
  const tabs = useOpenTabs();
  const [target, setTarget] = useState<{ x: number; y: number; tab: Tab } | null>(null);
  const [renamed, setRenamed] = useState<Tab | null>(null);

  useEffect(() => onClosePopups(() => setTarget(null)), []);

  const openMenu = (event: MouseEvent, tab: Tab) => {
    event.preventDefault();
    event.stopPropagation();
    closeAllPopups();
    setTarget({ x: event.clientX, y: event.clientY, tab });
  };

  const renderMenu = ({ x, y, tab }: { x: number; y: number; tab: Tab }) => {
    const index = tabs.findIndex((other) => other.id === tab.id);
    const isRow = layout === "row";
    const kind = tab.type === "terminal" ? "Terminals" : "Files";
    const isListed = (other: Tab) => !isRow || (other.type === "terminal") === (tab.type === "terminal");

    const item = (label: string, icon: ReactNode, action: () => void) => (
      <MenuViewItem
        variant="rightclick"
        icon={icon}
        onClick={() => {
          setTarget(null);
          action();
        }}
      >
        {label}
      </MenuViewItem>
    );
    const close = (isIncluded: (other: Tab, otherIndex: number) => boolean) => () =>
      closeTabs(tabs.filter((other, i) => !other.pinned && isIncluded(other, i)).map((other) => other.id));
    const copy = (text: string) => () => {
      navigator.clipboard.writeText(text).catch(notifyError);
    };

    return (
      <MenuView variant="rightclick" open onClose={() => setTarget(null)} anchorX={x} anchorY={y}>
        <div className="px-3 pt-1 pb-2 flex items-center gap-2 mb-1 select-none border-b border-white/[0.06]">
          <TabIcon type={tab.type} size={11} colored />
          <span className="text-[11px] truncate text-[rgba(232,234,240,0.5)]">{tab.name}</span>
        </div>
        {item(tab.pinned ? "Unpin Tab" : "Pin Tab", <Pin size={13} />, () =>
          useSessionStore.getState().updateTab(tab.id, { pinned: !tab.pinned }),
        )}
        {tab.type === "terminal" && item("Rename Tab", <Edit3 size={13} />, () => setRenamed(tab))}
        <MenuViewSeparator />
        {item("Close Tab", <X size={13} />, () => closeTabs([tab.id]))}
        {item(
          isRow ? `Close Other ${kind}` : "Close Others",
          <XCircle size={13} />,
          close((other) => other.id !== tab.id && isListed(other)),
        )}
        {item(isRow ? `Close All ${kind}` : "Close All", <Trash2 size={13} />, close(isListed))}
        <MenuViewSeparator />
        {item(
          isRow ? "Close to Left" : "Close to Top",
          isRow ? <ArrowLeft size={13} /> : <ArrowUp size={13} />,
          close((_, i) => i < index),
        )}
        {item(
          isRow ? "Close to Right" : "Close to Bottom",
          isRow ? <ArrowRight size={13} /> : <ArrowDown size={13} />,
          close((_, i) => i > index),
        )}
        {tab.type === "file" && tab.filePath && (
          <>
            <MenuViewSeparator />
            {item("Copy Path", <Copy size={13} />, copy(tab.filePath))}
            {item(
              "Copy Relative Path",
              <ExternalLink size={13} />,
              copy(relativePath(tab.filePath, workspaceDirectory())),
            )}
          </>
        )}
      </MenuView>
    );
  };

  return {
    openMenu,
    menu: (
      <>
        {target && renderMenu(target)}
        {renamed && <RenameTabDialog tab={renamed} onClose={() => setRenamed(null)} />}
      </>
    ),
  };
}
