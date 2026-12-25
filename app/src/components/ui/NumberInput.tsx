import { Minus, Plus } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

interface NumberInputProps {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

export function NumberInput({ value, min, max, onChange }: NumberInputProps) {
  // While typing, the text can be empty or out of range.
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = (next: number) => {
    const valid = Number.isFinite(next) ? Math.min(max, Math.max(min, Math.round(next))) : value;
    setText(String(valid));
    if (valid !== value) onChange(valid);
  };

  return (
    <div className="flex items-center h-7 rounded-sm border border-white/[0.08] bg-white/[0.03] text-sm overflow-hidden">
      <StepButton title="Decrease" disabled={value <= min} onClick={() => commit(value - 1)}>
        <Minus size={12} />
      </StepButton>
      <input
        inputMode="numeric"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => commit(text.trim() === "" ? Number.NaN : Number(text))}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          else if (event.key === "ArrowUp") commit(value + 1);
          else if (event.key === "ArrowDown") commit(value - 1);
        }}
        className="w-10 bg-transparent text-center tabular-nums outline-none select-text"
      />
      <StepButton title="Increase" disabled={value >= max} onClick={() => commit(value + 1)}>
        <Plus size={12} />
      </StepButton>
    </div>
  );
}

interface StepButtonProps {
  title: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}

function StepButton({ children, ...props }: StepButtonProps) {
  return (
    <button
      type="button"
      className="h-full px-2 cursor-pointer hover:bg-white/[0.06] disabled:opacity-30 disabled:pointer-events-none"
      {...props}
    >
      {children}
    </button>
  );
}
