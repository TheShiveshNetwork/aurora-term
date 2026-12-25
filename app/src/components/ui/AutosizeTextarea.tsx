import { type ComponentProps, useLayoutEffect, useRef } from "react";

interface AutosizeTextareaProps extends ComponentProps<"textarea"> {
  value: string;
  maxHeight: number;
}

/** Is as high as its text, up to `maxHeight`. */
export function AutosizeTextarea({ value, maxHeight, ref, ...props }: AutosizeTextareaProps) {
  const element = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    if (!element.current) return;
    element.current.style.height = "auto";
    element.current.style.height = `${Math.min(element.current.scrollHeight, maxHeight)}px`;
  }, [value, maxHeight]);

  return (
    <textarea
      ref={(textarea) => {
        element.current = textarea;
        if (typeof ref === "function") return ref(textarea);
        if (ref) ref.current = textarea;
      }}
      rows={1}
      value={value}
      {...props}
    />
  );
}
