import { useState, type MouseEvent } from "react";
import { trackDrag } from "../lib/drag";

interface UseDragResizeOptions {
  /** The edge of the panel that has the handle. */
  edge: "left" | "right" | "top" | "bottom";
  min: number;
  max: number;
  initial: number;
}

export function useDragResize({ edge, min, max, initial }: UseDragResizeOptions) {
  const [size, setSize] = useState(initial);
  const isHorizontal = edge === "left" || edge === "right";
  const direction = edge === "right" || edge === "bottom" ? 1 : -1;

  const onMouseDown = (event: MouseEvent) => {
    event.preventDefault();
    trackDrag(
      event,
      ({ dx, dy }) => {
        const change = direction * (isHorizontal ? dx : dy);
        setSize(Math.min(max, Math.max(min, size + change)));
      },
      { cursor: isHorizontal ? "col-resize" : "row-resize" },
    );
  };

  return { size, onMouseDown };
}
