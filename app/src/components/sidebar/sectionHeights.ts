import type { SideSection } from "../../stores/useAppShellStore";

export const HEADER_HEIGHT = 30;
export const HANDLE_HEIGHT = 4;
const MIN_BODY_HEIGHT = 60;

export type SectionHeights = Record<SideSection, number>;

/** Scale the open sections so that together they fill the available height. */
export function fitHeights(
  heights: SectionHeights,
  open: SideSection[],
  available: number,
): SectionHeights {
  if (open.length === 0 || available <= 0) return heights;
  const fitted = { ...heights };
  const wanted = open.reduce((sum, section) => sum + Math.max(MIN_BODY_HEIGHT, heights[section]), 0);
  let remaining = available;
  open.forEach((section, index) => {
    const isLast = index === open.length - 1;
    const share = Math.round((Math.max(MIN_BODY_HEIGHT, heights[section]) * available) / wanted);
    fitted[section] = Math.max(MIN_BODY_HEIGHT, isLast ? remaining : share);
    remaining -= fitted[section];
  });
  return fitted;
}

/** Move the border between two open sections by `change` pixels. */
export function moveBorder(
  heights: SectionHeights,
  above: SideSection,
  below: SideSection,
  change: number,
): SectionHeights {
  const total = heights[above] + heights[below];
  const height = Math.min(
    total - MIN_BODY_HEIGHT,
    Math.max(MIN_BODY_HEIGHT, heights[above] + change),
  );
  return { ...heights, [above]: height, [below]: total - height };
}
