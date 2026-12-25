import { useMemo, useState } from "react";
import { Plus, MessageSquare, MoreHorizontal } from "lucide-react";
import { MenuView, MenuViewItem } from "../ui/MenuView";
import { IconButton } from "../ui/IconButton";
import { ResizeHandle } from "../ui/ResizeHandle";
import { TextShimmer } from "../chat/TextShimmer";
import { useDragResize } from "../../hooks/useDragResize";
import { groupSessionsByRecency } from "../../lib/agent/sessionGroups";
import { UNTITLED_SESSION } from "../../lib/agent/sessionTitle";
import { type SessionAgentState, useAgentStore } from "../../stores/useAgentStore";
import { SessionTitleInput } from "./SessionTitleInput";

interface AgentLeftPanelProps {
  activeSessionId: string | null;
  /** Without an id it shows the start screen for a new session. */
  onOpen: (id: string | null) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
}

export function AgentLeftPanel({ activeSessionId, onOpen, onRename, onDelete }: AgentLeftPanelProps) {
  const sessions = useAgentStore((state) => state.sessions);
  const { size, onMouseDown } = useDragResize({ edge: "right", min: 200, max: 450, initial: 240 });
  const [menuSessionId, setMenuSessionId] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);

  // By creation time, because `updatedAt` changes with the progress of a run and
  // would reorder the list.
  const groups = useMemo(
    () =>
      groupSessionsByRecency(
        Object.entries(sessions).filter(([, session]) => session.isAgentViewSession),
        ([, session]) => session.createdAt ?? session.updatedAt ?? 0,
      ),
    [sessions],
  );

  const renderSession = ([id, session]: [string, SessionAgentState]) => {
    const isActive = id === activeSessionId;
    const isEditing = id === editingSessionId;
    const title = session.title || UNTITLED_SESSION;

    return (
      <div
        key={id}
        onClick={() => !isEditing && onOpen(id)}
        className={`group flex items-center justify-between pl-2 pr-1 py-1 rounded-sm text-xs hover:bg-white/[0.04] text-white/70 hover:text-white transition-all cursor-pointer border ${
          isActive
            ? "bg-white/[0.06] text-white font-medium border-white/[0.04]"
            : "border-transparent"
        }`}
      >
        {isEditing ? (
          <SessionTitleInput
            title={title}
            onRename={(next) => onRename(id, next)}
            onDone={() => setEditingSessionId(null)}
            className="px-1.5 w-full"
          />
        ) : (
          <>
            <div className="flex items-center gap-1.5 min-w-0">
              <MessageSquare size={11} className="shrink-0 opacity-40" />
              {session.titlePending ? (
                <TextShimmer className="truncate text-[11px] text-white/40">{title}</TextShimmer>
              ) : (
                <span className="truncate">{title}</span>
              )}
            </div>

            <div className="relative">
              <IconButton
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuSessionId(menuSessionId === id ? null : id);
                }}
                title="Session Actions"
              >
                <MoreHorizontal size={12} />
              </IconButton>

              <MenuView
                open={menuSessionId === id}
                onClose={() => setMenuSessionId(null)}
                className="absolute right-0 mt-1 w-40 z-[999]"
                style={{ pointerEvents: "auto" }}
              >
                <MenuViewItem
                  onClick={() => {
                    setMenuSessionId(null);
                    onOpen(id);
                  }}
                >
                  Open Session
                </MenuViewItem>
                <MenuViewItem
                  onClick={() => {
                    setMenuSessionId(null);
                    setEditingSessionId(id);
                  }}
                >
                  Rename Session
                </MenuViewItem>
                <MenuViewItem
                  onClick={() => {
                    setMenuSessionId(null);
                    onDelete(id);
                  }}
                  danger
                >
                  Delete Session
                </MenuViewItem>
              </MenuView>
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div
      className="shrink-0 flex flex-col h-full bg-[#0F131A] border-r border-white/[0.06] select-none relative"
      style={{ width: size }}
    >
      <div className="p-3">
        <button
          onClick={() => onOpen(null)}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-white/[0.08] hover:bg-white/[0.05] text-xs font-semibold text-on-surface cursor-pointer transition-all"
        >
          <Plus size={14} />
          New Session
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin px-2 space-y-2">
        {groups.length === 0 ? (
          <div className="text-xs mt-4 text-white/20 italic text-center">No previous sessions</div>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="space-y-0.5">
              <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/25 sticky top-0 bg-[#0F131A] z-10">
                {group.label}
              </div>
              {group.items.map(renderSession)}
            </div>
          ))
        )}
      </div>

      <ResizeHandle edge="right" onMouseDown={onMouseDown} />
    </div>
  );
}
