import { type MouseEvent, useState } from "react";
import { trackDrag } from "../lib/drag";

/** Divides a container into two parts. The handle has to be a child of the container. */
export function useSplitRatio(axis: "x" | "y", margin = 0.15) {
  const [ratio, setRatio] = useState(0.5);

  const onMouseDown = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    const container = event.currentTarget.parentElement?.getBoundingClientRect();
    const length = (axis === "x" ? container?.width : container?.height) ?? 0;
    if (length <= 0) return;
    trackDrag(
      event,
      ({ dx, dy }) => {
        const moved = (axis === "x" ? dx : dy) / length;
        setRatio(Math.min(1 - margin, Math.max(margin, ratio + moved)));
      },
      { cursor: axis === "x" ? "col-resize" : "row-resize" },
    );
  };

  return { ratio, onMouseDown };
}
