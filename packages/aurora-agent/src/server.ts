import { timingSafeEqual } from 'node:crypto';
import fastify from 'fastify';
import { z, ZodError } from 'zod';
import { rootLogger } from './logger';
import { registerProjectRoutes } from './routes/project';
import { registerQuestionRoutes } from './routes/questions';
import { registerRunRoutes } from './routes/runs';
import { updateRuntimeSettings } from './runtime-settings';

const log = rootLogger.child({ module: 'server' });

/** Enough for minutes of recorded speech, in base64. */
const MAX_BODY_BYTES = 32 * 1024 * 1024;

const settingsSchema = z.object({ env: z.record(z.string()) });

function isSame(actual: string, expected: string): boolean {
  const [a, b] = [Buffer.from(actual), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createServer(token?: string) {
  const server = fastify({ logger: false, bodyLimit: MAX_BODY_BYTES });

  // Any process and any web page on this machine can reach the port, and the
  // routes run commands and write files. The app passes this token when it starts
  // the agent. Without one, the agent was started by hand.
  if (token) {
    server.addHook('onRequest', async (request, reply) => {
      if (!isSame(request.headers.authorization ?? '', `Bearer ${token}`)) {
        return reply.code(401).send({ status: 'error', message: 'Unauthorized' });
      }
    });
  }

  server.setErrorHandler((error, request, reply) => {
    const status = error instanceof ZodError ? 400 : (error.statusCode ?? 500);
    log.error('A request failed', { method: request.method, route: request.routeOptions.url, error: error.message });
    return reply.code(status).send({ status: 'error', message: error.message });
  });

  server.get('/global/health', async () => ({ status: 'ok' }));

  /** Applies changed AI settings, so that the agent need not restart. */
  server.post('/api/settings', async (request) => {
    updateRuntimeSettings(settingsSchema.parse(request.body).env);
    return { status: 'ok' };
  });

  registerRunRoutes(server);
  registerQuestionRoutes(server);
  registerProjectRoutes(server);
  return server;
}

export async function startServer(port: number, token?: string) {
  const address = await createServer(token).listen({ port, host: '127.0.0.1' });
  log.info('The agent is ready', { address });
}
