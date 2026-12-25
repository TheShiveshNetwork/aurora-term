import { errorMessage } from '../runs/errors';
import { getRuntimeSettings } from '../runtime-settings';

const TIMEOUT_MS = 60_000;

/** Providers with the transcription API of OpenAI. The first one that has a key is used. */
const PROVIDERS = [
  { name: 'groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3' },
  { name: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'whisper-1' },
];

interface Recording {
  audioBase64: string;
  mimeType?: string;
  language?: string;
}

export type Transcription = { status: 'ok'; text: string } | { status: 'error'; message: string };

export function extensionFor(mimeType: string): string {
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'm4a';
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mpeg')) return 'mp3';
  return 'webm';
}

function failure(message: string): Transcription {
  return { status: 'error', message };
}

/** Speech recognition of the web view does not work in the app, so a provider does it. */
export async function transcribeAudio({ audioBase64, mimeType, language }: Recording): Promise<Transcription> {
  const { apiKeys } = getRuntimeSettings();
  const provider = PROVIDERS.find(({ name }) => apiKeys[name]);
  if (!provider) {
    return failure('Voice input needs a speech-to-text provider. Add a Groq or OpenAI API key in Settings → AI.');
  }
  const audio = Buffer.from(audioBase64, 'base64');
  if (audio.length === 0) return failure('No audio was captured.');

  const type = mimeType || 'audio/webm';
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audio)], { type }), `recording.${extensionFor(type)}`);
  form.append('model', provider.model);
  form.append('response_format', 'json');
  if (language) form.append('language', language);

  try {
    const response = await fetch(`${provider.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKeys[provider.name]}` },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      return failure(`Transcription failed (${response.status}): ${detail || response.statusText}`);
    }
    const { text } = (await response.json()) as { text?: unknown };
    if (typeof text !== 'string' || !text.trim()) return failure('Transcription returned no text.');
    return { status: 'ok', text: text.trim() };
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return failure('Transcription timed out. Try a shorter recording.');
    }
    return failure(`Could not reach the transcription provider: ${errorMessage(error)}`);
  }
}
