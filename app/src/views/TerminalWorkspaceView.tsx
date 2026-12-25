import { Terminal } from "lucide-react";
import { TerminalPane } from "../components/terminal/TerminalPane";
import { EmptyState } from "../components/ui/EmptyState";
import { useAppShellStore } from "../stores/useAppShellStore";
import { useSessionStore } from "../stores/useSessionStore";

interface TerminalWorkspaceViewProps {
  sessionId: string;
  isVisible: boolean;
}

export function TerminalWorkspaceView({ sessionId, isVisible }: TerminalWorkspaceViewProps) {
  const hasInteracted = useAppShellStore((state) => state.interactedSessions[sessionId] ?? false);
  const isAlternate = useSessionStore((state) => state.alternateBufferActive[sessionId] ?? false);

  return (
    <div className="relative h-full flex flex-row bg-surface-container-low overflow-hidden">
      <div className="flex-1 h-full min-w-0">
        <TerminalPane isVisible={isVisible} sessionId={sessionId} />
      </div>
      {!hasInteracted && !isAlternate && (
        <div className="absolute inset-0 z-10 pb-12 h-full flex items-center justify-center">
          <EmptyState icon={<Terminal size={48} />} title="Ready for commands or AI prompts" />
        </div>
      )}
    </div>
  );
}
