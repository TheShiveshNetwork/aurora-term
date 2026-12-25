import { ChevronDown } from "lucide-react";
import { useStickToBottomContext } from "use-stick-to-bottom";

export function ScrollToBottomButton() {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  if (isAtBottom) return null;
  return (
    <button
      onClick={() => void scrollToBottom()}
      title="Scroll to the newest message"
      className="absolute bottom-4 right-8 z-30 h-10 w-10 flex items-center justify-center rounded-full border border-white/15 bg-surface text-[rgba(232,234,240,0.8)] hover:bg-surface-container-high cursor-pointer transition-colors animate-in fade-in duration-150"
    >
      <ChevronDown size={20} />
    </button>
  );
}
