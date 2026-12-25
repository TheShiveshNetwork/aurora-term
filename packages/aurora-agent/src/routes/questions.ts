import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { chatAgent } from '../agents/chat-agent';
import { codeCompletionAgent } from '../agents/code-completion-agent';
import { resolveModel } from '../agents/models';
import { generateSessionTitle } from '../assist/session-title';
import { transcribeAudio } from '../assist/transcribe';
import { rootLogger } from '../logger';
import { inWorkspace } from '../project/workspace';
import { readEnvelope } from '../runs/envelope';
import { describeError, errorMessage } from '../runs/errors';

const log = rootLogger.child({ module: 'questions' });

const QUESTION_TIMEOUT_MS = 45_000;
const COMPLETION_TIMEOUT_MS = 20_000;

const questionSchema = z.object({
  message: z.string().trim().min(1),
  model: z.string().nullish(),
  workspace: z.string().nullish(),
});
const completionSchema = z.object({
  context_before: z.string(),
  language: z.string().nullish(),
  workspace: z.string().nullish(),
});
const titleSchema = z.object({ goal: z.string().trim().min(1), model: z.string().nullish() });
const recordingSchema = z.object({
  audio_base64: z.string(),
  mime_type: z.string().nullish(),
  language: z.string().nullish(),
});

function completionPrompt(context: string, language: string): string {
  return `You are a code completion engine. Complete the code at the cursor position (marked by █).
Respond with ONLY the completion text - no explanations, no markdown, no backticks, no surrounding code.

Language: ${language}

Context:
${context}█

Completion:`;
}

/** What needs a model, but no tools and no thread. */
export function registerQuestionRoutes(server: FastifyInstance) {
  server.post('/api/btw', async (request) => {
    const { message, model, workspace } = questionSchema.parse(request.body);
    try {
      const options = {
        abortSignal: AbortSignal.timeout(QUESTION_TIMEOUT_MS),
        ...(model && { model: await resolveModel('balanced', model) }),
      };
      const response = await inWorkspace(workspace, () => chatAgent.generate(message, options));
      if (response.error) throw response.error;
      const { status, message: answer } = readEnvelope(response.text);
      return { status, message: answer };
    } catch (error) {
      log.warn('A question failed', { error: errorMessage(error) });
      return { status: 'error', message: describeError(error) };
    }
  });

  server.post('/api/inline-complete', async (request) => {
    const { context_before, language, workspace } = completionSchema.parse(request.body);
    if (!context_before.trim()) return { status: 'completed', completion: '' };
    try {
      const { text, error } = await inWorkspace(workspace, () =>
        codeCompletionAgent.generate(completionPrompt(context_before, language ?? 'unknown'), {
          abortSignal: AbortSignal.timeout(COMPLETION_TIMEOUT_MS),
        }),
      );
      if (error) throw error;
      return { status: 'completed', completion: text.trim() };
    } catch (error) {
      log.warn('A completion failed', { error: errorMessage(error) });
      return { status: 'error', completion: '' };
    }
  });

  server.post('/api/session/title', async (request) => {
    const { goal, model } = titleSchema.parse(request.body);
    try {
      return { status: 'ok', title: await generateSessionTitle(goal, model ?? undefined) };
    } catch (error) {
      log.warn('No title for a session', { error: errorMessage(error) });
      return { status: 'error', title: null };
    }
  });

  server.post('/api/transcribe', async (request) => {
    const { audio_base64, mime_type, language } = recordingSchema.parse(request.body);
    return transcribeAudio({
      audioBase64: audio_base64,
      mimeType: mime_type ?? undefined,
      language: language ?? undefined,
    });
  });
}
