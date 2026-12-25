import type { Tab } from "@aurora/types";
import { Pin, X } from "lucide-react";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { trackDrag } from "../../lib/drag";
import { activateTab, closeTabs } from "../../lib/tabs";
import { useSessionStore } from "../../stores/useSessionStore";
import { StreamingText } from "../tabs/StreamingText";
import { TabIcon } from "../tabs/TabIcon";
import { useOpenTabs } from "../tabs/useOpenTabs";
import { useTabMenu } from "../tabs/useTabMenu";

/** A click can move the mouse a little too. */
const MIN_DISTANCE = 4;

export function OpenTabs() {
  const tabs = useOpenTabs();
  const activeTabId = useSessionStore((state) => state.activeTabId);
  const { openMenu, menu } = useTabMenu({ layout: "column" });
  const containerRef = useRef<HTMLDivElement>(null);
  /** The dragged tab goes to the place of `target`. */
  const [drag, setDrag] = useState<{ id: string; target: string | null } | null>(null);

  useEffect(() => {
    if (!activeTabId) return;
    containerRef.current
      ?.querySelector(`[data-tab-id="${CSS.escape(activeTabId)}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeTabId]);

  const startDrag = (event: MouseEvent, tab: Tab) => {
    if (event.button !== 0 || tab.pinned || (event.target as Element).closest("button")) return;
    let target: string | null = null;
    trackDrag(
      event,
      ({ dy, clientX, clientY }) => {
        if (target === null && Math.abs(dy) <= MIN_DISTANCE) return;
        const row = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-tab-id]");
        const over = tabs.find((other) => other.id === row?.dataset.tabId);
        target = over && !over.pinned && over.id !== tab.id ? over.id : null;
        setDrag({ id: tab.id, target });
      },
      {
        cursor: "grabbing",
        onEnd: () => {
          setDrag(null);
          const { tabs: current, reorderTabs } = useSessionStore.getState();
          const from = current.findIndex((other) => other.id === tab.id);
          const to = current.findIndex((other) => other.id === target);
          if (from !== -1 && to !== -1) reorderTabs(from, to);
        },
      },
    );
  };

  if (tabs.length === 0) {
    return <div className="text-[11px] italic px-3 py-3 select-none text-[rgba(232,234,240,0.2)]">No open tabs</div>;
  }

  const dragIndex = tabs.findIndex((tab) => tab.id === drag?.id);
  return (
    <div ref={containerRef} className="relative px-1 flex flex-col gap-1">
      {tabs.map((tab, index) => {
        const isActive = tab.id === activeTabId;
        const isDragging = tab.id === drag?.id;
        return (
          <div
            key={tab.id}
            data-tab-id={tab.id}
            onMouseDown={(event) => startDrag(event, tab)}
            onClick={() => activateTab(tab.id)}
            onContextMenu={(event) => openMenu(event, tab)}
            className={`group relative flex items-center gap-2 mx-1 pl-2 pr-1 py-1 rounded-md border cursor-pointer transition-colors select-none ${
              isActive
                ? "bg-[rgba(214,214,214,0.1)] border-[#2c2c2c] text-[#E8EAF0]"
                : "border-transparent text-[rgba(232,234,240,0.65)] hover:bg-white/[0.04]"
            } ${isDragging ? "opacity-50 scale-[0.97]" : ""}`}
          >
            {tab.id === drag?.target && (
              <div
                className={`absolute left-1 right-1 h-[3px] rounded-[2px] pointer-events-none z-10 bg-[#4F8CFF] ${
                  dragIndex < index ? "-bottom-1" : "-top-1"
                }`}
              />
            )}
            <TabIcon type={tab.type} size={13} colored />
            <StreamingText
              name={tab.name}
              streaming={tab.streaming ?? false}
              className={`text-[12px] truncate min-w-0 flex-1 ${tab.missing ? "line-through opacity-50" : ""}`}
            />
            {tab.pinned && <Pin size={10} className="shrink-0 text-[rgba(232,234,240,0.25)]" />}
            {tab.dirty && <span className="w-2 h-2 rounded-full shrink-0 bg-[#E8EAF0]" />}
            <button
              onClick={(event) => {
                event.stopPropagation();
                closeTabs([tab.id]);
              }}
              title="Close Tab"
              className="shrink-0 opacity-0 group-hover:opacity-100 hover:bg-surface-variant/40 rounded p-0.5 transition-colors text-[rgba(232,234,240,0.35)] hover:text-[#E8EAF0]"
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
      {menu}
    </div>
  );
}
