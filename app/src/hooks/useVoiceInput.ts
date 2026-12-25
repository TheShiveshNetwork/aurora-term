import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../lib/errors";
import { system } from "../lib/ipc";
import { notifyError } from "../lib/notify";

interface UseVoiceInputOptions {
  onTranscript: (text: string) => void;
  getCurrentValue: () => string;
}

/** The first one that the webview supports is used. */
const PREFERRED_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
const CHUNK_SIZE = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // In parts, because each byte becomes an argument.
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK_SIZE));
  }
  return btoa(binary);
}

function append(current: string, addition: string): string {
  return current && !/\s$/.test(current) ? `${current} ${addition}` : current + addition;
}

function describeFailure(error: unknown): string {
  return error instanceof DOMException && error.name === "NotAllowedError"
    ? "Microphone permission is required for voice input."
    : `Voice input failed: ${errorMessage(error)}`;
}

function release(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

async function transcribe(audio: Blob): Promise<string> {
  if (audio.size === 0) throw new Error("No audio was captured.");
  const bytes = new Uint8Array(await audio.arrayBuffer());
  const { status, text, message } = await system.agentTranscribe(toBase64(bytes), audio.type);
  if (status !== "ok" || !text) throw new Error(message || "The transcription failed.");
  return text.trim();
}

/**
 * Records in the webview and transcribes with the provider of the user. The Web
 * Speech API is no option: its cloud service cannot be reached from the webview.
 */
export function useVoiceInput({ onTranscript, getCurrentValue }: UseVoiceInputOptions) {
  const [isListening, setIsListening] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const isMountedRef = useRef(true);
  const isStartingRef = useRef(false);
  const latest = useRef({ onTranscript, getCurrentValue });
  useEffect(() => {
    latest.current = { onTranscript, getCurrentValue };
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      release(recorderRef.current?.stream ?? null);
      recorderRef.current = null;
    };
  }, []);

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // The view can be gone by the time that the user allows the microphone.
    if (!isMountedRef.current) {
      release(stream);
      return;
    }

    const mimeType = PREFERRED_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    recorder.addEventListener("dataavailable", (event) => chunks.push(event.data));
    recorder.addEventListener("stop", () => {
      release(stream);
      if (!isMountedRef.current) return;
      recorderRef.current = null;
      setIsListening(false);
      transcribe(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }))
        .then((text) => latest.current.onTranscript(append(latest.current.getCurrentValue(), text)))
        .catch((error) => notifyError(describeFailure(error)));
    });
    recorder.start();
    recorderRef.current = recorder;
    setIsListening(true);
  }, []);

  const toggleListening = useCallback(() => {
    if (recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (isStartingRef.current) return;
    isStartingRef.current = true;
    start()
      .catch((error) => notifyError(describeFailure(error)))
      .finally(() => {
        isStartingRef.current = false;
      });
  }, [start]);

  return { isListening, toggleListening };
}
