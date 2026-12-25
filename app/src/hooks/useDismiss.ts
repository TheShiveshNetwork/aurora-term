import { type RefObject, useEffect, useRef } from "react";

/** Calls `onDismiss` when the user clicks outside of an open popup or presses Escape. */
export function useDismiss(ref: RefObject<HTMLElement | null>, isOpen: boolean, onDismiss: () => void) {
  const latestHandler = useRef(onDismiss);
  useEffect(() => {
    latestHandler.current = onDismiss;
  });

  useEffect(() => {
    if (!isOpen) return;
    const onMouseDown = ({ target }: MouseEvent) => {
      if (target instanceof Node && !ref.current?.contains(target)) latestHandler.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") latestHandler.current();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [ref, isOpen]);
}
