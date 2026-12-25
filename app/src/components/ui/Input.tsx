import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export const INPUT_CLASS =
  "w-full bg-background border border-outline rounded-[8px] px-2.5 py-1.5 text-[11px] font-code-base text-on-background outline-none cursor-text select-text";

interface InputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function Input({ value, onChange, placeholder }: InputProps) {
  return (
    <input
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={INPUT_CLASS}
    />
  );
}

export function SecretInput({ value, onChange, placeholder }: InputProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  return (
    <div className="relative">
      <input
        type={isRevealed ? "text" : "password"}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={`${INPUT_CLASS} pr-9`}
      />
      <button
        type="button"
        title={isRevealed ? "Hide" : "Show"}
        onClick={() => setIsRevealed(!isRevealed)}
        className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md hover:bg-white/[0.06] transition-all cursor-pointer text-on-background/40 hover:text-on-background/70"
      >
        {isRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </div>
  );
}
