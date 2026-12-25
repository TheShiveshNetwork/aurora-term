import { afterEach, describe, expect, it } from 'vitest';
import { updateRuntimeSettings } from '../src/runtime-settings';
import { extensionFor, transcribeAudio } from '../src/assist/transcribe';

describe('extensionFor', () => {
  it('maps the container types MediaRecorder can emit', () => {
    expect(extensionFor('audio/webm;codecs=opus')).toBe('webm');
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extensionFor('audio/mp4')).toBe('m4a');
    expect(extensionFor('audio/wav')).toBe('wav');
    expect(extensionFor('audio/mpeg')).toBe('mp3');
  });

  it('falls back to webm for anything unrecognised', () => {
    expect(extensionFor('')).toBe('webm');
    expect(extensionFor('application/octet-stream')).toBe('webm');
  });
});

describe('transcribeAudio', () => {
  afterEach(() => updateRuntimeSettings({}));

  it('explains what is missing when no provider is configured', async () => {
    updateRuntimeSettings({});
    expect(await transcribeAudio({ audioBase64: 'AAAA' })).toEqual({
      status: 'error',
      message: expect.stringMatching(/Groq or OpenAI API key/),
    });
  });

  it('rejects an empty recording instead of calling a provider', async () => {
    updateRuntimeSettings({ GROQ_API_KEY: 'test' });
    expect(await transcribeAudio({ audioBase64: '   ' })).toEqual({ status: 'error', message: 'No audio was captured.' });
  });
});
