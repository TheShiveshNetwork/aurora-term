import { type ChangeEvent, type KeyboardEvent, type SubmitEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGhostCompletion } from "../../hooks/useGhostCompletion";
import { useHistoryNavigation } from "../../hooks/useHistoryNavigation";
import { interruptCommand } from "../../lib/terminal/commands";
import { useBlockStore } from "../../stores/useBlockStore";
import { SlashMenu, type SlashMenuHandle } from "./SlashMenu";

const SLASH_COMMAND = /(^|\s)\/(\w*)$/;
const MAX_HEIGHT = 350;
const TEXT_CLASS = "font-code-base text-sm font-normal leading-[22px]";

interface GhostInputProps {
  sessionId: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
  /** Starts with the oldest command. */
  history: string[];
  /** The folder in which file names are completed. */
  cwd: string;
  /** Prompts for the agent have no history and no completion. */
  variant: "command" | "prompt";
  placeholder: string;
  className?: string;
  onSlashOpenChange: (open: boolean) => void;
}

/** The text field of the command bar, with a proposal in gray behind the text. */
export function GhostInput({
  sessionId,
  value,
  onChange,
  onSubmit,
  history,
  cwd,
  variant,
  placeholder,
  className = "",
  onSlashOpenChange,
}: GhostInputProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLSpanElement>(null);
  const slashMenuRef = useRef<SlashMenuHandle>(null);
  const [ghostLeft, setGhostLeft] = useState(0);
  /** The text for which the user closed the slash menu. */
  const [dismissedValue, setDismissedValue] = useState<string | null>(null);

  const isCommand = variant === "command";
  const { navigateUp, navigateDown, reset } = useHistoryNavigation(history);

  const caret = inputRef.current?.selectionStart ?? value.length;
  const slashQuery = SLASH_COMMAND.exec(value.slice(0, caret))?.[2];
  const slashOpen = slashQuery !== undefined && dismissedValue !== value;

  const completion = useGhostCompletion(value, history, cwd, isCommand);
  const ghost = caret >= value.length ? completion : "";

  useEffect(() => onSlashOpenChange(slashOpen), [slashOpen, onSlashOpenChange]);

  useEffect(() => {
    const handleFocus = (event: Event) => {
      if ((event as CustomEvent<{ sessionId: string }>).detail.sessionId === sessionId) inputRef.current?.focus();
    };
    window.addEventListener("aurora-focus-terminal-input", handleFocus);
    return () => window.removeEventListener("aurora-focus-terminal-input", handleFocus);
  }, [sessionId]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
    input.style.overflowY = input.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
  }, [value]);

  useLayoutEffect(() => {
    if (mirrorRef.current) setGhostLeft(mirrorRef.current.getBoundingClientRect().width);
  }, [value]);

  const replaceText = (text: string, newCaret: number) => {
    onChange(text);
    reset();
    requestAnimationFrame(() => inputRef.current?.setSelectionRange(newCaret, newCaret));
  };

  const acceptGhost = (): boolean => {
    const input = inputRef.current;
    if (!ghost || !input || input.selectionStart !== value.length || input.selectionEnd !== value.length) return false;
    replaceText(value + ghost, value.length + ghost.length);
    return true;
  };

  const insertSlashCommand = (command: string) => {
    const position = inputRef.current?.selectionStart ?? value.length;
    // As a function, because `$` in a replacement text has a meaning.
    const before = value.slice(0, position).replace(SLASH_COMMAND, (_, space: string) => space + command);
    replaceText(before + value.slice(position), before.length);
  };

  /** Returns whether the menu used the key. */
  const handleSlashMenuKey = (event: KeyboardEvent): boolean => {
    const menu = slashMenuRef.current;
    if (event.key === "Escape") {
      setDismissedValue(value);
      return true;
    }
    if (!menu || menu.count() === 0) return false;
    if (event.key === "ArrowDown") menu.move(1);
    else if (event.key === "ArrowUp") menu.move(-1);
    else if (event.key === "Tab" || event.key === "Enter") menu.selectHighlighted();
    else return false;
    return true;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter also ends the input of Chinese, Japanese and Korean characters.
    if (event.nativeEvent.isComposing) return;

    if (event.key === "c" && event.ctrlKey && isCommand) {
      const input = event.currentTarget;
      const hasSelection = input.selectionStart !== input.selectionEnd;
      if (hasSelection || !useBlockStore.getState().runningBlockId[sessionId]) return;
      event.preventDefault();
      interruptCommand(sessionId);
      return;
    }
    if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;

    if (slashOpen && handleSlashMenuKey(event)) {
      event.preventDefault();
      return;
    }
    if (!isCommand) return;

    switch (event.key) {
      case "Tab":
        event.preventDefault();
        acceptGhost();
        break;
      case "ArrowRight":
        if (acceptGhost()) event.preventDefault();
        break;
      case "ArrowUp":
        event.preventDefault();
        onChange(navigateUp(value));
        break;
      case "ArrowDown":
        event.preventDefault();
        onChange(navigateDown(value));
        break;
      case "Enter":
        event.preventDefault();
        event.currentTarget.form?.requestSubmit();
        break;
    }
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    reset();
    onChange(event.target.value);
  };

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    reset();
    onSubmit(event);
  };

  return (
    <form onSubmit={handleSubmit} className={`ghost-input flex items-start ${className}`} onClick={() => inputRef.current?.focus()}>
      <div className="relative flex-1 flex items-start overflow-hidden">
        <span
          ref={mirrorRef}
          aria-hidden="true"
          className={`invisible pointer-events-none absolute left-5 top-3 whitespace-pre ${TEXT_CLASS}`}
        >
          {value}
        </span>

        <textarea
          ref={inputRef}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          rows={1}
          wrap="soft"
          className={`aurora-ta w-full bg-transparent border-none focus:ring-0 mt-4 pb-1 px-5 placeholder:text-outline/80 outline-none text-on-surface relative z-10 resize-none overflow-x-hidden whitespace-pre-wrap break-words ${TEXT_CLASS}`}
          style={{ maxHeight: `${MAX_HEIGHT}px` }}
        />

        {ghost && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-[var(--ghost-left)] top-4 pb-1 z-0 select-none whitespace-pre ${TEXT_CLASS} text-on-surface-variant/40`}
            style={{ ["--ghost-left" as string]: `${20 + ghostLeft}px` }}
          >
            {ghost}
          </span>
        )}

        <SlashMenu
          ref={slashMenuRef}
          open={slashOpen}
          filter={slashQuery ?? ""}
          inputRef={inputRef}
          onInsert={insertSlashCommand}
        />
      </div>
    </form>
  );
}
