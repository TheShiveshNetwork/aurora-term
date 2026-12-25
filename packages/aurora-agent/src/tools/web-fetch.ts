import type { LookupAddress } from 'node:dns';
import { lookup } from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { z } from 'zod';
import { defineTool } from './define-tool';
import { htmlToText } from './html';

const TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 5 * 1024 * 1024;
/** About 15,000 tokens. It stays in the history of the conversation. */
const MAX_CHARS = 60_000;

const privateNetworks = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  privateNetworks.addSubnet(network, prefix, 'ipv4');
}
const publicIpv6 = new BlockList();
publicIpv6.addSubnet('2000::', 3, 'ipv6');
/** These have an IPv4 address in them, which can be a private one. */
const ipv6Tunnels = new BlockList();
ipv6Tunnels.addSubnet('2001::', 32, 'ipv6');
ipv6Tunnels.addSubnet('2002::', 16, 'ipv6');

function isPublic({ address, family }: LookupAddress): boolean {
  if (family === 4) return !privateNetworks.check(address, 'ipv4');
  return publicIpv6.check(address, 'ipv6') && !ipv6Tunnels.check(address, 'ipv6');
}

/**
 * The user is not asked before a page is fetched, and a page can tell the model
 * to fetch another one. So it must not reach services on this machine or in the
 * local network.
 */
async function resolvePublic({ protocol, hostname }: URL): Promise<LookupAddress[]> {
  if (protocol !== 'http:' && protocol !== 'https:') throw new Error('URL must start with http:// or https://');
  const host = hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  const publicAddresses = addresses.filter(isPublic);
  if (publicAddresses.length === 0) {
    throw new Error(`${hostname} is in a private network. This tool only fetches public pages.`);
  }
  return publicAddresses;
}

/** Connects to `addresses`, because the name could belong to another one when it is looked up again. */
function get(url: URL, addresses: LookupAddress[], signal: AbortSignal): Promise<http.IncomingMessage> {
  const options: https.RequestOptions = {
    signal,
    headers: {
      Accept: 'text/html,text/plain,application/xhtml+xml',
      'Accept-Encoding': 'identity',
      // Some sites, like Wikipedia, refuse requests without it.
      'User-Agent': 'node',
    },
    lookup: (_host, { all }, callback) => {
      const [first] = addresses;
      if (all) callback(null, addresses);
      else callback(null, first?.address ?? '', first?.family);
    },
  };
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    client.get(url, options, resolve).on('error', reject);
  });
}

async function fetchPublic(address: string): Promise<http.IncomingMessage> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(address);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const response = await get(url, await resolvePublic(url), signal);
    const { statusCode = 0, headers } = response;
    if (statusCode < 300 || statusCode >= 400 || !headers.location) return response;
    response.destroy();
    url = new URL(headers.location, url);
  }
  throw new Error('The page redirects too often.');
}

async function readText(response: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('The page is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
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
    const status = response.statusCode ?? 0;
    if (status < 200 || status >= 300) {
      response.destroy();
      throw new Error(`The server answered with status ${status}.`);
    }
    const body = await readText(response);
    const isHtml = /html/i.test(response.headers['content-type'] ?? 'text/html');
    const content = format === 'html' || !isHtml ? body : htmlToText(body, format);
    if (content.length <= MAX_CHARS) return { content };
    return { content: content.slice(0, MAX_CHARS), truncated: `The page has ${content.length} characters.` };
  },
});
