import { FileText, Plus, Terminal } from "lucide-react";
import { useState } from "react";
import { openTerminal, openWorkspaceTab } from "../../lib/tabs";
import { useAppShellStore } from "../../stores/useAppShellStore";
import { MenuView, MenuViewItem } from "../ui/MenuView";

const SIZES = {
  small: {
    button: "w-6 h-6 rounded-md text-[rgba(232,234,240,0.35)] hover:bg-white/[0.06] hover:text-[#E8EAF0]",
    icon: 14,
  },
  large: {
    button:
      "w-9 h-9 rounded-[10px] border border-white/[0.07] bg-white/[0.04] text-[rgba(232,234,240,0.5)] hover:bg-[rgba(79,140,255,0.10)] hover:text-[#4F8CFF]",
    icon: 15,
  },
};

export function NewTabButton({ size }: { size: keyof typeof SIZES }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { button, icon } = SIZES[size];

  const addTerminal = () => {
    setIsMenuOpen(false);
    // A new terminal without its input would look broken.
    useAppShellStore.getState().setChatInputOpen(true);
    void openTerminal();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={(event) => (event.shiftKey ? setIsMenuOpen(true) : addTerminal())}
        className={`flex items-center justify-center transition-all cursor-pointer ${button}`}
        title="New Tab (click: terminal, shift+click: options)"
      >
        <Plus size={icon} />
      </button>
      <MenuView
        open={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        className="absolute right-0 top-[calc(100%+4px)] min-w-[132px]"
      >
        <MenuViewItem icon={<Terminal size={12} />} onClick={addTerminal}>
          Terminal Tab
        </MenuViewItem>
        <MenuViewItem
          icon={<FileText size={12} />}
          onClick={() => {
            setIsMenuOpen(false);
            openWorkspaceTab();
          }}
        >
          Workspace Tab
        </MenuViewItem>
      </MenuView>
    </div>
  );
}
