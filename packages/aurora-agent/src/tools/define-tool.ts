import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { rootLogger } from '../logger';
import { errorMessage } from '../runs/errors';

const log = rootLogger.child({ module: 'tools' });

/** What the app answers to a call. See `resumeData` in `routes/runs.ts`. */
const approvalSchema = z.object({
  approved: z.literal(true),
  /** Why the app did not carry out the call. */
  refusal: z.string().optional(),
  result: z.unknown(),
});

interface ToolDefinition<Input extends z.ZodTypeAny> {
  id: string;
  description: string;
  input: Input;
  /** For tools that change something or need the app. Those never run without its approval. */
  needsApproval?: boolean;
  /** `result` is what the app sent with its approval. An error is told to the model. */
  execute: (input: z.output<Input>, result: unknown) => Promise<object>;
}

/** Creates a tool that answers `{ success, error?, ... }`. */
export function defineTool<Input extends z.ZodTypeAny>(definition: ToolDefinition<Input>) {
  const { id, description, input: inputSchema, needsApproval, execute } = definition;
  return createTool({
    id,
    description,
    inputSchema,
    requireApproval: needsApproval,
    execute: async (input: z.output<Input>, context) => {
      const approval = approvalSchema.safeParse(context?.agent?.resumeData).data;
      if (approval?.refusal) return { success: false, refused: true, error: approval.refusal };
      if (needsApproval && !approval) return { success: false, error: 'The user has not approved this call.' };
      try {
        return { success: true, ...(await execute(input, approval?.result)) };
      } catch (error) {
        log.info('A tool failed', { tool: id });
        return { success: false, error: errorMessage(error) };
      }
    },
  });
}
