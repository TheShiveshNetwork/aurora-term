import type { Tab } from "@aurora/types";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef } from "react";
import { activateTab, closeTabs } from "../../lib/tabs";
import { useSessionStore } from "../../stores/useSessionStore";
import { NewTabButton } from "./NewTabButton";
import { StreamingText } from "./StreamingText";
import { TabIcon } from "./TabIcon";
import { useOpenTabs } from "./useOpenTabs";
import { useTabDrag } from "./useTabDrag";
import { useTabMenu } from "./useTabMenu";
import { useTabScroll } from "./useTabScroll";

const SCROLL_DISTANCE = 220;

/** Shows the tabs of the current view in full, and the others only with their icon. */
export function TabBar({ showsTerminals }: { showsTerminals: boolean }) {
  const tabs = useOpenTabs();
  const activeTabId = useSessionStore((state) => state.activeTabId);
  const containerRef = useRef<HTMLDivElement>(null);
  const canScroll = useTabScroll(containerRef, tabs.length);
  const { draggedId, startDrag } = useTabDrag(containerRef, tabs);
  const { openMenu, menu } = useTabMenu({ layout: "row" });

  useEffect(() => {
    if (!activeTabId) return;
    containerRef.current
      ?.querySelector(`[data-tab-id="${CSS.escape(activeTabId)}"]`)
      ?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  }, [activeTabId]);

  const scroll = (left: number) => containerRef.current?.scrollBy({ left, behavior: "smooth" });

  return (
    <div className="flex items-center w-full h-13.5 px-3 gap-2 bg-[#0A0D14] border-b border-white/5">
      {canScroll.left && (
        <ScrollButton title="Scroll Left" onClick={() => scroll(-SCROLL_DISTANCE)}>
          <ChevronLeft size={15} />
        </ScrollButton>
      )}

      <div
        ref={containerRef}
        id="aurora-tab-bar"
        className={`flex items-start h-full pt-[5px] flex-1 gap-1 overflow-x-auto overflow-y-hidden min-w-0 relative ${
          canScroll.left || canScroll.right ? "has-tabs-scrollbar" : ""
        }`}
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const next = tabs[index + 1];
          return (
            <Fragment key={tab.id}>
              <div
                data-tab-id={tab.id}
                onMouseDown={(event) => startDrag(event, index)}
                onClick={() => activateTab(tab.id)}
                onContextMenu={(event) => openMenu(event, tab)}
                title={tab.pinned ? `${tab.name} (Pinned)` : tab.name}
                className={`safari-tab group relative select-none !h-9 ${isActive ? "active" : ""} ${
                  tab.id === draggedId ? "is-dragging z-50" : ""
                } ${
                  (tab.type === "terminal") === showsTerminals
                    ? "!flex-[1_1_150px] !min-w-[150px]"
                    : "!flex-[0_0_40px] !justify-center !p-0 !gap-0"
                }`}
              >
                <TabIcon type={tab.type} size={14} />
                {(tab.type === "terminal") === showsTerminals && <TabContent tab={tab} isActive={isActive} />}
              </div>
              {next && !isActive && next.id !== activeTabId && (
                <div
                  className={`shrink-0 w-px h-[25px] mt-[5px] bg-white/[0.06] transition-opacity ${
                    draggedId ? "opacity-0" : ""
                  }`}
                />
              )}
            </Fragment>
          );
        })}
      </div>

      {canScroll.right && (
        <ScrollButton title="Scroll Right" onClick={() => scroll(SCROLL_DISTANCE)}>
          <ChevronRight size={15} />
        </ScrollButton>
      )}
      <NewTabButton size="large" />
      {menu}
    </div>
  );
}

function TabContent({ tab, isActive }: { tab: Tab; isActive: boolean }) {
  return (
    <>
      <StreamingText
        name={tab.name}
        streaming={tab.streaming ?? false}
        className={`truncate max-w-[160px] ${isActive ? "pr-3 text-on-surface" : ""} ${
          tab.missing ? "line-through opacity-50" : ""
        }`}
      />
      <button
        onClick={(event) => {
          event.stopPropagation();
          closeTabs([tab.id]);
        }}
        title="Close Tab"
        className="absolute right-1.5 w-5 h-5 shrink-0 flex items-center justify-center rounded transition-all duration-200 hover:bg-surface-variant/40 text-on-surface-variant/40 hover:text-on-surface-variant"
      >
        {tab.dirty && <span className="w-2 h-2 rounded-full bg-[#4F8CFF] group-hover:hidden" />}
        <X
          size={14}
          className={tab.dirty ? "hidden group-hover:block" : isActive ? "" : "opacity-0 group-hover:opacity-100"}
        />
      </button>
    </>
  );
}

function ScrollButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="shrink-0 w-7 h-8 flex items-center justify-center rounded-[8px] transition-all cursor-pointer animate-in fade-in duration-200 text-[rgba(232,234,240,0.35)] hover:bg-white/5 hover:text-[#4F8CFF]"
    >
      {children}
    </button>
  );
}
