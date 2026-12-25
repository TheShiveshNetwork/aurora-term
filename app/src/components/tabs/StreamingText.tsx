import { useEffect, useState } from "react";

const CHARS_PER_TICK = 3;
const TICK_MS = 16;

interface StreamingTextProps {
  name: string;
  streaming: boolean;
  className?: string;
}

/** Types out the text while `streaming` is set. */
export function StreamingText({ name, streaming, className }: StreamingTextProps) {
  const [length, setLength] = useState(0);

  useEffect(() => {
    if (!streaming) return;
    setLength(0);
    const timer = setInterval(() => {
      setLength((current) => {
        if (current >= name.length) clearInterval(timer);
        return current + CHARS_PER_TICK;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [name, streaming]);

  return <span className={className}>{streaming ? name.slice(0, length) : name}</span>;
}
