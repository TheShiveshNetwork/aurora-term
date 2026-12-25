import { Check, ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import type { ProviderName } from "@aurora/types";
import { useDismiss } from "../../hooks/useDismiss";
import { getProvider, PROVIDER_IDS } from "../../lib/providers";
import { ProviderIcon } from "./ProviderIcon";

interface ProviderSelectorProps {
  activeProvider: ProviderName;
  onChange: (name: ProviderName) => void;
}

export function ProviderSelector({ activeProvider, onChange }: ProviderSelectorProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useDismiss(ref, open, () => setOpen(false));

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-3 w-full p-3 rounded-xl border border-white/[0.04] bg-[#161920]/40 hover:bg-[#1c202a]/60 transition-all cursor-pointer text-left"
      >
        <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/[0.02] border border-white/[0.04] shrink-0">
          <ProviderIcon name={activeProvider} size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-[#E8EAF0]">{getProvider(activeProvider).displayName}</div>
          <div className="text-[11px] text-[#E8EAF0]/40">Selected provider</div>
        </div>
        <ChevronDown size={16} className={`text-white/30 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 z-50 rounded-xl border border-white/[0.06] bg-[#1c202a] shadow-xl overflow-hidden">
          {PROVIDER_IDS.map((name) => {
            const selected = name === activeProvider;
            return (
              <button
                key={name}
                onClick={() => {
                  onChange(name);
                  setOpen(false);
                }}
                className={`flex items-center gap-3 w-full px-3 py-2.5 text-left transition-all cursor-pointer hover:bg-white/[0.04] ${selected ? "bg-blue-500/8" : ""}`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center bg-white/[0.02] border shrink-0 ${selected ? "border-blue-500/30" : "border-white/[0.04]"}`}>
                  <ProviderIcon name={name} size={16} />
                </div>
                <span className={`text-[13px] ${selected ? "text-[#E8EAF0] font-medium" : "text-[#E8EAF0]/60"}`}>
                  {getProvider(name).displayName}
                </span>
                {selected && <Check size={16} className="ml-auto text-[#4F8CFF]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
