/** Parts of the names of models that are known to fail, also in a point release or at another provider. */
const FRAGILE_MODELS = ['llama-2', 'llama-3', 'llama3', 'meta/llama'];

/**
 * Mastra puts the working memory into the prompt with XML tags, which cannot be
 * changed. Llama models take those for a call, and then write
 * `<function=name{...}>` instead of real tool calls (#55).
 */
export function supportsWorkingMemory(modelId: string): boolean {
  const name = modelId.toLowerCase();
  return !FRAGILE_MODELS.some((fragile) => name.includes(fragile));
}
