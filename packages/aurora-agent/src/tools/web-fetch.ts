import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { z } from 'zod';
import { defineTool } from './define-tool';

const TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 5 * 1024 * 1024;

const privateNetworks = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const) {
  privateNetworks.addSubnet(network, prefix, 'ipv4');
}
privateNetworks.addAddress('::', 'ipv6');
privateNetworks.addAddress('::1', 'ipv6');
privateNetworks.addSubnet('fc00::', 7, 'ipv6');
privateNetworks.addSubnet('fe80::', 10, 'ipv6');

/**
 * The user is not asked before a page is fetched, and a page can tell the model
 * to fetch another one. So it must not reach services on this machine or in the
 * local network.
 */
async function assertPublic({ protocol, hostname }: URL) {
  if (protocol !== 'http:' && protocol !== 'https:') throw new Error('URL must start with http:// or https://');
  const host = hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  for (const { address, family } of addresses) {
    if (privateNetworks.check(address, family === 6 ? 'ipv6' : 'ipv4')) {
      throw new Error(`${hostname} is in a private network. This tool only fetches public pages.`);
    }
  }
}

async function fetchPublic(address: string): Promise<Response> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(address);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    await assertPublic(url);
    const response = await fetch(url, {
      headers: { Accept: 'text/html,text/plain,application/xhtml+xml' },
      redirect: 'manual',
      signal,
    });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) return response;
    await response.body?.cancel();
    url = new URL(location, url);
  }
  throw new Error('The page redirects too often.');
}

async function readText(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('The page is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function htmlToText(html: string, format: 'text' | 'markdown'): string {
  let text = html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
  if (format === 'markdown') {
    text = text
      .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, title) => `\n\n${'#'.repeat(Number(level))} ${title}\n\n`)
      .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, '\n\n$1\n\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
  }
  return text
    .replace(/<[^>]+>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&nbsp;', ' ')
    // Last, so that `&amp;lt;` becomes `&lt;` and not `<`.
    .replaceAll('&amp;', '&')
    .replace(/\n\s*\n\s*\n/g, '\n\n')
    .trim();
}

export const webFetchTool = defineTool({
  id: 'web_fetch',
  description:
    'Fetch raw content from a public URL and convert it to clean markdown, text, or HTML. Useful for looking up docs or APIs.',
  input: z.object({
    url: z.string().describe('The HTTP/HTTPS URL to fetch content from.'),
    format: z.enum(['text', 'markdown', 'html']).default('markdown').describe('Format to return content in.'),
  }),
  execute: async ({ url, format }) => {
    const response = await fetchPublic(url);
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`The server answered with status ${response.status}.`);
    }
    const body = await readText(response);
    const isHtml = /html/i.test(response.headers.get('content-type') ?? 'text/html');
    return { content: format === 'html' || !isHtml ? body : htmlToText(body, format) };
  },
});
