import { useDragResize } from "../../hooks/useDragResize";
import type { AppViewMode } from "../../stores/useAppShellStore";
import { AgentDetails } from "../agents/AgentDetails";
import { AgentOverlay } from "../agents/AgentOverlay";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { ResizeHandle } from "../ui/ResizeHandle";

interface RightPanelProps {
  viewMode: AppViewMode;
  sessionId: string | null;
  onClose: () => void;
}

export function RightPanel({ viewMode, sessionId, onClose }: RightPanelProps) {
  const { size, onMouseDown } = useDragResize({ edge: "left", min: 240, max: 600, initial: 380 });
  const Panel = viewMode === "agent" ? AgentDetails : AgentOverlay;

  return (
    <div
      className="relative shrink-0 flex flex-col z-25 bg-[#0F131A] border-l border-white/[0.06]"
      style={{ width: size }}
    >
      <ResizeHandle edge="left" onMouseDown={onMouseDown} />
      <ErrorBoundary>
        <Panel sessionId={sessionId} onClose={onClose} />
      </ErrorBoundary>
    </div>
  );
}
