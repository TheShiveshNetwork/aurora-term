import type { ModelInfo, ProviderName } from "@aurora/types";
import { ai, type AppConfig, config, type ProviderConfig, system } from "./ipc";
import { PROVIDERS } from "./providers";

const FAST_NAMES = ["instant", "flash", "mini", "small", "lite", "-8b", "3b"];
const POWERFUL_NAMES = ["opus", "pro", "large", "120b", "405b", "max"];

type ModelChoice = Pick<ProviderConfig, "fast_model" | "balanced_model" | "powerful_model" | "selected_model">;

/**
 * Replaces models that the provider does not offer anymore. Resolves to null
 * when the choice is still fine. New installations have no models yet, as the
 * app has no defaults of its own that could go out of date.
 */
export function repairModels(current: ModelChoice, offered: ModelInfo[]): ModelChoice | null {
  const isOffered = (id: string | null) => offered.some((model) => model.id === id);
  // Most of what the agent does needs tools.
  const withTools = offered.filter((model) => model.supports_tools);
  const candidates = (withTools.length > 0 ? withTools : offered).map((model) => model.id);
  const [first] = candidates;
  const last = candidates[candidates.length - 1];
  const middle = candidates[Math.floor((candidates.length - 1) / 2)];
  if (!first || !last || !middle) return null;

  if (current.selected_model) {
    return isOffered(current.selected_model) ? null : { ...current, selected_model: middle };
  }
  if ([current.fast_model, current.balanced_model, current.powerful_model].every(isOffered)) return null;
  const named = (names: string[]) => candidates.find((id) => names.some((name) => id.toLowerCase().includes(name)));
  return {
    ...current,
    fast_model: named(FAST_NAMES) ?? first,
    balanced_model: middle,
    powerful_model: named(POWERFUL_NAMES) ?? last,
  };
}

async function findRepair(name: ProviderName, appConfig: AppConfig): Promise<ModelChoice | null> {
  try {
    return repairModels(appConfig.ai[name], await ai.fetchModels(name));
  } catch (error) {
    // Without a connection the models stay as they are until the next start.
    console.warn(`Failed to list the models of ${name}:`, error);
    return null;
  }
}

/** Checks the chosen models of all providers that can be asked for theirs. */
export async function syncProviderModelDefaults() {
  try {
    const [appConfig, hasApiKey] = await Promise.all([config.get(), ai.getProviderStatus()]);
    const usable = PROVIDERS.filter(
      ({ id, requiresApiKey }) => appConfig.ai[id].enabled && (!requiresApiKey || hasApiKey[id]),
    );
    const repairs = await Promise.all(
      usable.map(async ({ id }) => ({ id, models: await findRepair(id, appConfig) })),
    );
    if (repairs.every(({ models }) => models === null)) return;

    // The user can have saved other settings while the providers were asked.
    const latest = await config.get();
    const repaired = { ...latest, ai: { ...latest.ai } };
    for (const { id, models } of repairs) {
      if (models) repaired.ai[id] = { ...latest.ai[id], ...models };
    }
    await config.saveGlobal(repaired);
    await system.agentUpdateSettings(repaired);
  } catch (error) {
    console.warn("Failed to check the models of the providers:", error);
  }
}
