import { X } from "lucide-react";

export function PanelHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 h-13 shrink-0 select-none border-b border-white/[0.06]">
      <span className="text-[12px] font-semibold tracking-wide text-on-surface">{title}</span>
      <button
        onClick={onClose}
        className="p-1.5 rounded-[8px] transition-all cursor-pointer text-[rgba(232,234,240,0.3)] hover:text-[#E8EAF0] hover:bg-white/[0.06]"
        title="Close panel"
      >
        <X size={13} />
      </button>
    </div>
  );
}
