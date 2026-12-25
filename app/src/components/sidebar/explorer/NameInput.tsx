import { useState } from "react";

interface NameInputProps {
  initialValue?: string;
  placeholder?: string;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}

export function NameInput({ initialValue = "", placeholder, onSubmit, onCancel }: NameInputProps) {
  const [value, setValue] = useState(initialValue);

  return (
    <input
      autoFocus
      value={value}
      placeholder={placeholder}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") onCancel();
        if (event.key !== "Enter") return;
        const name = value.trim();
        if (name && name !== initialValue) onSubmit(name);
        else onCancel();
      }}
      onBlur={onCancel}
      onClick={(event) => event.stopPropagation()}
      className="flex-1 min-w-0 ml-0.5 text-sm leading-[1.4] bg-surface-container-high border border-primary/40 rounded px-1 outline-none text-on-surface placeholder:text-outline/30 focus:border-primary/70 transition-colors"
    />
  );
}
