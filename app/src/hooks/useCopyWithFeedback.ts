import { useCallback, useEffect, useRef, useState } from "react";

export function useCopyWithFeedback(timeout = 2000) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const handleCopy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), timeout);
    } catch (error) {
      console.error("Copy failed:", error);
    }
  }, [timeout]);

  return { copied, handleCopy };
}
