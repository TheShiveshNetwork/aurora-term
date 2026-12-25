import { ChevronRight, Sparkles } from "lucide-react";
import { SelectedBadge, useSettings } from "./SettingsShared";
import { PROVIDER_IDS, PROVIDERS } from "../../lib/providers";
import { ProviderSelector } from "./ProviderSelector";
import { ProviderIcon } from "./ProviderIcon";

export default function AISettingsView() {
  const { draft, setActiveProvider, openProvider } = useSettings();
  const activeProvider = PROVIDER_IDS.find((id) => id === draft.config.ai.active_provider) ?? "anthropic";

  return (
    <div className="space-y-6 text-sm" id="setting-ai-providers">
      <div>
        <h2 className="text-xl font-semibold text-white tracking-tight">AI Providers</h2>
        <p className="text-xs text-white/40 mt-1">Manage the AI providers Aurora can use.</p>
      </div>

      <div className="space-y-2" id="setting-default-provider">
        <h3 className="text-xs font-semibold text-white/40 uppercase tracking-wider">Selected Provider</h3>
        <ProviderSelector activeProvider={activeProvider} onChange={setActiveProvider} />
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-white/40 uppercase tracking-wider">All Providers</h3>
        <div className="space-y-2">
          {PROVIDERS.map(({ id, displayName, requiresApiKey }) => (
            <button
              key={id}
              onClick={() => openProvider(id)}
              className={`flex items-center gap-3 w-full p-3 rounded-xl border border-white/[0.04] bg-[#161920]/40 hover:bg-[#1c202a]/60 transition-all cursor-pointer text-left ${
                id === activeProvider ? "ring-1 ring-blue-500/20" : ""
              }`}
            >
              <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-white/[0.02] border border-white/[0.04] shrink-0">
                <ProviderIcon name={id} size={18} />
              </div>
              <span className="text-sm font-medium text-[#E8EAF0]">{displayName}</span>
              {id === activeProvider && <SelectedBadge />}
              {!requiresApiKey && (
                <span className="text-[10px] px-2 py-0.5 rounded-md font-medium tracking-wide bg-white/5 text-white/50 border border-white/10">
                  Local
                </span>
              )}
              <ChevronRight size={15} className="ml-auto text-white/30" />
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-2 text-xs text-white/40">
        <Sparkles size={14} className="text-white/30" />
        <span>Aurora will use the selected provider for all AI features.</span>
      </div>
    </div>
  );
}
