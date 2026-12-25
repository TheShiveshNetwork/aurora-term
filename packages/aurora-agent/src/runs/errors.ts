import { getRuntimeSettings } from '../runtime-settings';

const RATE_LIMIT = /\b(?:429|529)\b|rate.?limit|overloaded|too many requests/i;
const TRANSPORT =
  /unable to (connect|reach|access)|econnrefused|econnreset|enotfound|getaddrinfo|fetch failed|failed to fetch|network|timed? ?out|etimedout|socket|\b(?:502|503|504)\b|proxy|tunnel|certificate|ssl|tls|dns|could not be reached|no route|connection|upstream|service unavailable|temporarily unavailable/i;

const TOO_LONG = /context.?(?:length|window|size)|too (?:long|large|many tokens)|maximum.{0,40}tokens|token limit/i;
const MISSING_RUN = /could not find a suspended run/i;

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isRateLimit(error: unknown): boolean {
  return RATE_LIMIT.test(errorMessage(error));
}

/** True when the model cannot read that much. */
export function isTooLong(error: unknown): boolean {
  return TOO_LONG.test(errorMessage(error));
}

/** True for failures that have nothing to do with the prompt, so sending it again can help. */
export function isTransient(error: unknown): boolean {
  const message = errorMessage(error);
  return !MISSING_RUN.test(message) && (RATE_LIMIT.test(message) || TRANSPORT.test(message));
}

/**
 * Explains a failed generation to the user. The provider's own words always
 * stay in the message, because they can say what to do ("upgrade at ...").
 */
export function describeError(error: unknown): string {
  const message = errorMessage(error).trim() || 'Unknown error';
  if (MISSING_RUN.test(message)) {
    return 'This step can no longer be continued, because the agent was restarted. Send your request again.';
  }
  const { activeProvider: provider, baseUrls, apiKeys } = getRuntimeSettings();
  const baseUrl = baseUrls[provider];
  const hint =
    (baseUrl ? ` (base URL: ${baseUrl})` : '') +
    (apiKeys[provider] || provider === 'ollama' ? '' : ' - no API key is configured for this provider.');

  if (isRateLimit(error)) {
    return `The AI provider (${provider}) is rate-limited or overloaded: ${message}${hint} Wait a moment and try again, or switch the provider or model in Settings → AI.`;
  }
  if (isTransient(error)) {
    return `Connection error: ${message}${hint} The AI provider (${provider}) could not be reached. Check your network connection and the provider in Settings → AI, then try again.`;
  }
  return `Agent provider error: ${message}`;
}
