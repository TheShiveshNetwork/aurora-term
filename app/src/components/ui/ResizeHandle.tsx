import type { MouseEvent } from "react";

interface ResizeHandleProps {
  /** The edge of the panel that the handle sits on. */
  edge: "left" | "right";
  onMouseDown: (event: MouseEvent) => void;
}

export function ResizeHandle({ edge, onMouseDown }: ResizeHandleProps) {
  return (
    <div
      onMouseDown={onMouseDown}
      className={`absolute top-0 w-1.5 h-full cursor-col-resize z-30 group/handle select-none ${
        edge === "left" ? "left-0" : "right-0"
      }`}
      title="Drag to resize"
    >
      <div
        className={`w-px h-full transition-colors group-hover/handle:bg-[rgba(79,140,255,0.35)] ${
          edge === "left" ? "mr-auto" : "ml-auto"
        }`}
      />
    </div>
  );
}
