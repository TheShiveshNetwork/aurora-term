import { useRef } from "react";

interface SessionTitleInputProps {
  title: string;
  onRename: (title: string) => void;
  onDone: () => void;
  className: string;
}

export function SessionTitleInput({ title, onRename, onDone, className }: SessionTitleInputProps) {
  // Leaving the field saves, but Escape removes the field and that counts as leaving too.
  const cancelled = useRef(false);
  return (
    <input
      type="text"
      className={`bg-white/5 border border-white/10 rounded py-0.5 text-xs text-white focus:outline-none focus:border-primary font-medium ${className}`}
      defaultValue={title}
      onKeyDown={(event) => {
        if (event.key === "Escape") cancelled.current = true;
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
      onBlur={(event) => {
        const next = event.target.value.trim();
        if (!cancelled.current && next && next !== title) onRename(next);
        onDone();
      }}
      onClick={(event) => event.stopPropagation()}
      autoFocus
    />
  );
}
