import { Agent } from '@mastra/core/agent';
import { withProjectRules } from './instructions';
import { resolveModel } from './models';

const PROMPT = `You are a professional code completion and code editing engine.
Return only code - no explanation, no conversational filler, no markdown fences, no JSON
wrapping, even when the completion is ambiguous or risky. If context is insufficient to
complete confidently, return your best single completion rather than asking a question -
you have no way to ask one.
For code completion: return only the text to append.
For code editing: return only the final modified code block.
Wrong: "Here's the completion: \`\`\`js\\nconst x = 1;\\n\`\`\`"
Right: "const x = 1;"`;

export const codeCompletionAgent = new Agent({
  id: 'codeCompletionAgent',
  name: 'Code Completion Agent',
  description: 'Completes code at the cursor.',
  instructions: () => withProjectRules(PROMPT),
  model: () => resolveModel('fast'),
  defaultOptions: {
    maxSteps: 1,
    modelSettings: { temperature: 0.2 },
  },
});
