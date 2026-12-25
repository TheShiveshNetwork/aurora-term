/** The AI settings of the app. They arrive as environment variables, both at the start and when they change. */
interface RuntimeSettings {
  /** In lower case. Empty when none is chosen. */
  activeProvider: string;
  models: { fast: string; balanced: string; powerful: string };
  baseUrls: Partial<Record<string, string>>;
  apiKeys: Partial<Record<string, string>>;
}

type Environment = Record<string, string | undefined>;

function readSettings(environment: Environment): RuntimeSettings {
  const read = (name: string) => environment[name] || undefined;
  return {
    activeProvider: (environment.ACTIVE_AI_PROVIDER ?? '').trim().toLowerCase(),
    models: {
      fast: environment.ACTIVE_AI_MODEL_FAST ?? '',
      balanced: environment.ACTIVE_AI_MODEL_BALANCED ?? '',
      powerful: environment.ACTIVE_AI_MODEL_POWERFUL ?? '',
    },
    baseUrls: {
      anthropic: read('ANTHROPIC_BASE_URL'),
      gemini: read('GEMINI_BASE_URL'),
      'gpt-oss': read('GPT_OSS_BASE_URL'),
      nvidia: read('NVIDIA_BASE_URL'),
      ollama: read('OLLAMA_BASE_URL'),
      openai: read('OPENAI_BASE_URL'),
    },
    apiKeys: {
      anthropic: read('ANTHROPIC_API_KEY'),
      gemini: read('GOOGLE_GENERATIVE_AI_API_KEY'),
      'gpt-oss': read('GPT_OSS_API_KEY'),
      groq: read('GROQ_API_KEY'),
      kimi: read('KIMI_API_KEY'),
      nvidia: read('NVIDIA_API_KEY'),
      openai: read('OPENAI_API_KEY'),
    },
  };
}

let settings = readSettings(process.env);

export function getRuntimeSettings(): RuntimeSettings {
  return settings;
}

/** Replaces all settings, so a provider that has no key anymore does not keep its old one. */
export function updateRuntimeSettings(environment: Environment) {
  settings = readSettings(environment);
}
