import { create } from "zustand";
import type { ProviderName, ProviderConfig } from "@aurora/types";

// Model defaults are intentionally NOT hardcoded here. They are hydrated from
// the persisted config at bootstrap (applyAppConfig) and then healed against
// each provider's live model list - see lib/modelDefaults.ts
const emptyModels = { fastModel: "", balancedModel: "", powerfulModel: "", selectedModel: "" };

interface AIStore {
  activeProvider: ProviderName;
  providers: Record<ProviderName, ProviderConfig>;

  setActiveProvider: (provider: ProviderName) => void;
  updateProviderConfig: (provider: ProviderName, config: Partial<ProviderConfig>) => void;
}

export const useAIStore = create<AIStore>((set) => ({
  activeProvider: "groq",
  providers: {
    groq: {
      name: "groq",
      enabled: true,
      hasApiKey: false,
      baseUrl: undefined,
      ...emptyModels,
    },
    anthropic: {
      name: "anthropic",
      enabled: true,
      hasApiKey: false,
      baseUrl: undefined,
      ...emptyModels,
    },
    openai: {
      name: "openai",
      enabled: false,
      hasApiKey: false,
      baseUrl: "https://api.openai.com/v1",
      ...emptyModels,
    },
    gemini: {
      name: "gemini",
      enabled: false,
      hasApiKey: false,
      baseUrl: undefined,
      ...emptyModels,
    },
    nvidia: {
      name: "nvidia",
      enabled: false,
      hasApiKey: false,
      baseUrl: "https://integrate.api.nvidia.com/v1",
      ...emptyModels,
    },
    ollama: {
      name: "ollama",
      enabled: false,
      hasApiKey: true, // Local doesn't need key
      baseUrl: "http://localhost:11434",
      ...emptyModels,
    },
  },

  setActiveProvider: (provider) => set({ activeProvider: provider }),
  updateProviderConfig: (provider, config) =>
    set((state) => ({
      providers: {
        ...state.providers,
        [provider]: {
          ...state.providers[provider],
          ...config,
        },
      },
    })),
}));
