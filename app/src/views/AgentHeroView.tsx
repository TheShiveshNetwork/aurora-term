import { type ComponentProps, useEffect, useRef, useState } from "react";
import { AgentPromptInput } from "../components/agents/AgentPromptInput";
import { ProviderSetupPrompt, useHasApiKeyConfigured } from "../components/agents/ProviderSetupPrompt";

const PHRASES = [
  { before: "How can I ", colored: "help you", after: " today?" },
  { before: "What do you ", colored: "want me to farm", after: " today?" },
];
const PHRASE_INTERVAL_MS = 5500;

const CHIPS = [
  { label: "Code", icon: "code", prompt: "Write code to " },
  { label: "Explain", icon: "explain", prompt: "Explain " },
  { label: "Refactor", icon: "refactor", prompt: "Refactor " },
  { label: "Debug", icon: "debug", prompt: "Debug " },
  { label: "Test", icon: "test", prompt: "Write tests for " },
];

function ChipIcon({ type }: { type: string }) {
  switch (type) {
    case "code":
      return <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M4 3L1 7L4 11M10 3L13 7L10 11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>;
    case "explain":
      return <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><rect x="1" y="1" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.3" /><path d="M4 7h6M4 5h6M4 9h4" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" /></svg>;
    case "refactor":
      return <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M7 2a5 5 0 100 10A5 5 0 007 2zM7 5v2l1.5 1.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>;
    case "debug":
      return <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M7 1l1.2 4.8L13 7l-4.8 1.2L7 13l-1.2-4.8L1 7l4.8-1.2z" stroke="currentColor" strokeWidth="1.2" /></svg>;
    case "test":
      return <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M2 4h10M2 7h6M2 10h8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>;
    default:
      return null;
  }
}

/** Shows one phrase after the other. The old one leaves upwards, the next one comes from below. */
function usePhrase() {
  const [index, setIndex] = useState(0);
  const [warpClass, setWarpClass] = useState("");

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const interval = setInterval(() => {
      setWarpClass("warp-exit");
      timeout = setTimeout(() => {
        setIndex((current) => (current + 1) % PHRASES.length);
        setWarpClass("warp-enter");
        timeout = setTimeout(() => setWarpClass(""), 20);
      }, 50);
    }, PHRASE_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, []);

  return { phrase: PHRASES[index] ?? PHRASES[0], warpClass };
}

type PromptInputProps = Omit<ComponentProps<typeof AgentPromptInput>, "taRef">;

/** The start screen of a new session. */
export function AgentHeroView({ promptInput }: { promptInput: PromptInputProps }) {
  const hasApiKey = useHasApiKeyConfigured();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { phrase, warpClass } = usePhrase();

  if (!hasApiKey) {
    return <ProviderSetupPrompt />;
  }

  return (
    <div className="flex items-center justify-center min-h-[480px] h-full px-6 py-[52px] pb-14 relative overflow-hidden bg-background font-sans select-text">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 pointer-events-none"
        style={{ width: "600px", height: "300px", background: "radial-gradient(ellipse at 50% 0%, rgba(55,80,200,0.07) 0%, transparent 70%)" }}
      />

      <div className="w-full max-w-[680px] flex flex-col items-center relative z-10">
        <div className="inline-flex items-center gap-[7px] bg-[rgba(80,90,200,0.18)] border border-[rgba(100,110,220,0.28)] rounded-full px-4 py-1.5 mb-2 select-none relative">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5L9.4 6.6L14.5 8L9.4 9.4L8 14.5L6.6 9.4L1.5 8L6.6 6.6Z" fill="#8899ff" />
          </svg>
            <span className="text-[13px] font-medium tracking-[0.01em] text-[#8899ff]">Aura Agent</span>
        </div>

        <div className="flex items-center justify-center select-none min-h-[64px] text-[32px] font-semibold text-[rgba(255,255,255,0.9)] tracking-tight font-sans whitespace-pre overflow-visible">
          <span className="leading-[1.2]">{phrase?.before}</span>
          <span className="inline-grid relative overflow-visible align-baseline">
            <span
              className={`warp-text text-[#8899ff] col-start-1 row-start-1 leading-[1.2] py-4 ${warpClass}`}
            >
              {[...(phrase?.colored ?? "")].map((char, index) => (
                <span key={index} className="inline-block transition-transform duration-75">
                  {char === " " ? "\u00A0" : char}
                </span>
              ))}
            </span>
          </span>
          <span className="leading-[1.2]">{phrase?.after}</span>
        </div>

        <div className="flex flex-wrap gap-2 justify-center mb-5">
          {CHIPS.map((chip) => (
            <button
                key={chip.label}
              onClick={() => {
                promptInput.onValueChange(chip.prompt);
                textareaRef.current?.focus();
              }}
              className="inline-flex items-center gap-1.5 bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.08)] rounded-lg px-3 py-1.5 text-[13px] text-[rgba(255,255,255,0.42)] cursor-pointer transition-all duration-150 font-sans hover:bg-[rgba(255,255,255,0.07)] hover:text-[rgba(255,255,255,0.75)] hover:border-[rgba(255,255,255,0.14)]"
            >
              <ChipIcon type={chip.icon} />{chip.label}
            </button>
          ))}
        </div>

        <div className="w-full">
          <AgentPromptInput {...promptInput} taRef={textareaRef} />
        </div>
      </div>
    </div>
  );
}
