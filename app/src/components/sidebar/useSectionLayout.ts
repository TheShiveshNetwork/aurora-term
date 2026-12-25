import { useCallback, useState, type MouseEvent } from "react";
import type { SideSection } from "../../stores/useAppShellStore";
import { trackDrag } from "../../lib/drag";
import {
  HANDLE_HEIGHT,
  HEADER_HEIGHT,
  fitHeights,
  moveBorder,
  type SectionHeights,
} from "./sectionHeights";

const INITIAL_HEIGHTS: SectionHeights = {
  folders: 400,
  "open-tabs": 150,
  outline: 200,
  timeline: 200,
  git: 200,
};

export interface SectionLayout {
  isOpen: boolean;
  onToggle: () => void;
  bodyHeight: number;
  /** The last open section takes the space that is left. */
  fillsRest: boolean;
  /** Only set when there is an open section below to share the height with. */
  onResizeStart?: (event: MouseEvent) => void;
}

/** Which of the visible sections are open, and how they share the height. */
export function useSectionLayout(visible: SideSection[]) {
  const [openSections, setOpenSections] = useState<ReadonlySet<SideSection>>(new Set(["folders"]));
  const [preferredHeights, setPreferredHeights] = useState(INITIAL_HEIGHTS);
  const [containerHeight, setContainerHeight] = useState(0);

  const containerRef = useCallback((container: HTMLDivElement) => {
    const observer = new ResizeObserver(() => setContainerHeight(container.clientHeight));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const open = visible.filter((section) => openSections.has(section));
  const available =
    containerHeight - visible.length * HEADER_HEIGHT - Math.max(0, open.length - 1) * HANDLE_HEIGHT;
  const heights = fitHeights(preferredHeights, open, available);

  const toggle = (section: SideSection) =>
    setOpenSections((previous) => {
      const next = new Set(previous);
      if (!next.delete(section)) next.add(section);
      return next;
    });

  const layoutOf = (section: SideSection): SectionLayout => {
    const below = open[open.indexOf(section) + 1];
    const isOpen = openSections.has(section);
    return {
      isOpen,
      onToggle: () => toggle(section),
      bodyHeight: heights[section],
      fillsRest: isOpen && !below,
      onResizeStart:
        isOpen && below
          ? (event) => {
              event.preventDefault();
              trackDrag(
                event,
                ({ dy }) => setPreferredHeights(moveBorder(heights, section, below, dy)),
                { cursor: "row-resize" },
              );
            }
          : undefined,
    };
  };

  return { containerRef, layoutOf };
}
