import { z } from 'zod';
import { defineTool } from './define-tool';

const answerSchema = z.object({ answer: z.string() });

export const askUserTool = defineTool({
  id: 'ask_user',
  description:
    'Ask the user a clarifying question or request inputs/choices when stuck or needing details. Pauses and prompts the user.',
  input: z.object({ question: z.string().describe('The question you want to ask the user.') }),
  needsApproval: true,
  execute: async (_input, result) => answerSchema.parse(result),
});
