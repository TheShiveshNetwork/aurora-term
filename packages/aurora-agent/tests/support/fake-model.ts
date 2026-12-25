import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Reply = { text: string } | { tool: string; args: Record<string, unknown> } | { status: number };

interface ModelRequest {
  model: string;
  messages: Array<{ role: string; content: unknown }>;
}

/** A provider with the API of OpenAI that gives the replies in `replies`, one after the other. */
export class FakeModel {
  readonly replies: Reply[] = [];
  readonly requests: ModelRequest[] = [];
  private server?: Server;

  async start(): Promise<string> {
    this.server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        const parsed: ModelRequest & { stream?: boolean } = JSON.parse(body);
        this.requests.push(parsed);
        const reply = this.replies.shift() ?? { text: '{"status":"completed","message":"No reply was prepared"}' };
        if ('status' in reply) {
          response.writeHead(reply.status, { 'content-type': 'application/json' });
          response.end('{"error":{"message":"service unavailable"}}');
          return;
        }
        const id = `call_${this.requests.length}`;
        const message =
          'text' in reply
            ? { role: 'assistant', content: reply.text }
            : {
                role: 'assistant',
                content: null,
                tool_calls: [
                  { index: 0, id, type: 'function', function: { name: reply.tool, arguments: JSON.stringify(reply.args) } },
                ],
              };
        const finish_reason = 'text' in reply ? 'stop' : 'tool_calls';
        const base = { id: 'x', created: 1, model: parsed.model };
        if (!parsed.stream) {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(JSON.stringify({ ...base, object: 'chat.completion', choices: [{ index: 0, message, finish_reason }] }));
          return;
        }
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const choice of [{ delta: message, finish_reason: null }, { delta: {}, finish_reason }]) {
          const chunk = { ...base, object: 'chat.completion.chunk', choices: [{ index: 0, ...choice }] };
          response.write(`data: ${JSON.stringify(chunk)}\n\n`);
        }
        response.end('data: [DONE]\n\n');
      });
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }

  stop() {
    this.server?.closeAllConnections();
    this.server?.close();
  }

  /** What the model was told last. */
  lastMessage(): string {
    return JSON.stringify(this.requests.at(-1)?.messages.at(-1)?.content);
  }
}
