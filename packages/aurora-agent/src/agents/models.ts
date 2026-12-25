import { getRuntimeSettings } from '../runtime-settings';

type Tier = 'fast' | 'balanced' | 'powerful';

interface ModelConfig {
  id: `${string}/${string}`;
  url?: string;
  apiKey?: string;
}

const OLLAMA_URL = 'http://localhost:11434';
const OLLAMA_CACHE_MS = 10_000;

let installedModels: { baseUrl: string; names: string[]; fetchedAt: number } | null = null;

async function fetchOllamaModels(baseUrl: string): Promise<string[]> {
  try {
    const response = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return [];
    const body = (await response.json()) as { models?: Array<{ name?: unknown }> } | null;
    return (body?.models ?? []).map(({ name }) => name).filter((name) => typeof name === 'string');
  } catch {
    return [];
  }
}

/** A failure is remembered too, so that an Ollama that is down does not delay every answer. */
async function getOllamaModels(baseUrl: string): Promise<string[]> {
  if (installedModels?.baseUrl !== baseUrl || Date.now() - installedModels.fetchedAt > OLLAMA_CACHE_MS) {
    installedModels = { baseUrl, names: await fetchOllamaModels(baseUrl), fetchedAt: Date.now() };
  }
  return installedModels.names;
}

/** Ollama needs the name with its tag, like `llama3.2:3b`. */
async function resolveOllamaModel(baseUrl: string, model: string): Promise<string> {
  const installed = await getOllamaModels(baseUrl);
  const [family = model] = model.split(':');
  if (installed.includes(model)) return model;
  return installed.find((name) => name.startsWith(family)) ?? installed[0] ?? model;
}

/** The model of the active provider: `override`, or else the one from the settings for `tier`. */
export async function resolveModel(tier: Tier, override?: string): Promise<ModelConfig> {
  const { activeProvider: provider, models, apiKeys, baseUrls } = getRuntimeSettings();
  if (!provider) throw new Error('No AI provider selected. Please select a provider in Settings → AI.');
  const model = (override || models[tier]).trim();
  if (!model) {
    throw new Error(`No model selected for provider '${provider}'. Please select a model in Settings → AI.`);
  }

  const apiKey = apiKeys[provider];
  const url = baseUrls[provider];
  switch (provider) {
    case 'groq':
      return { id: `groq/${model}`, apiKey };
    case 'gemini':
      return { id: `google/${model}`, apiKey, url };
    case 'kimi':
      return { id: `openai/${model}`, url: 'https://api.moonshot.cn/v1', apiKey };
    case 'gpt-oss':
      return { id: `openai/${model}`, url: url ?? `${OLLAMA_URL}/v1`, apiKey: apiKey ?? 'empty' };
    case 'ollama': {
      const baseUrl = (url || OLLAMA_URL).replace(/\/+$/, '').replace(/\/v1$/, '');
      return { id: `openai/${await resolveOllamaModel(baseUrl, model)}`, url: `${baseUrl}/v1`, apiKey: 'empty' };
    }
    default:
      return { id: `${provider}/${model}`, apiKey, url };
  }
}
