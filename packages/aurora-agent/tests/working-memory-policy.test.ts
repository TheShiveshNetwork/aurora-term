import { expect, it } from 'vitest';
import { supportsWorkingMemory } from '../src/agents/working-memory-policy';

it('has no working memory for Llama models, wherever they are hosted (#55)', () => {
  const fragile = ['llama-3.1-8b-instant', 'llama3.2:3b', 'nvidia/meta/llama-4-scout', 'GROQ/LLAMA-3.3-70B'];
  expect(fragile.filter(supportsWorkingMemory)).toEqual([]);
  const others = ['claude-sonnet-4-6', 'gpt-5.4-mini', 'openai/gpt-oss-120b', 'qwen/qwen3.6-27b'];
  expect(others.filter(supportsWorkingMemory)).toEqual(others);
});
