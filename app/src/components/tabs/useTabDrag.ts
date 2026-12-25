import type { Tab } from "@aurora/types";
import { type MouseEvent, type RefObject, useState } from "react";
import { flushSync } from "react-dom";
import { trackDrag } from "../../lib/drag";
import { useSessionStore } from "../../stores/useSessionStore";

/** A click can move the mouse a little too. */
const MIN_DISTANCE = 4;
/** How much of a tab the pointer has to pass to take its place. */
const PASSED_SHARE = 0.25;
const SCROLL_EDGE = 40;
const SCROLL_STEP = 8;
const SETTLE_MS = 280;

/** A drag can end with a click on whatever is below the pointer. */
function ignoreNextClick() {
  const ignore = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", ignore, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", ignore, true));
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** Lets each tab glide from where it was before `change` to its new place. */
function animate(elements: HTMLElement[], change: () => void) {
  const before = elements.map((element) => element.getBoundingClientRect().left);
  change();
  elements.forEach((element, index) => {
    const distance = (before[index] ?? 0) - element.getBoundingClientRect().left;
    element.animate([{ transform: `translateX(${distance}px)` }, { transform: "none" }], {
      duration: SETTLE_MS,
      easing: "cubic-bezier(0.34, 1.35, 0.64, 1)",
    });
  });
}

/**
 * Reorders the tabs in `containerRef` with the mouse. Only styles change during
 * the drag, and the new order is saved at the end. `tabs` has the shown order.
 */
export function useTabDrag(containerRef: RefObject<HTMLElement | null>, tabs: Tab[]) {
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const startDrag = (event: MouseEvent, index: number) => {
    const container = containerRef.current;
    const tab = tabs[index];
    if (event.button !== 0 || !container || !tab || tab.pinned) return;
    if ((event.target as Element).closest("button")) return;

    const elements = [...container.querySelectorAll<HTMLElement>("[data-tab-id]")];
    const slots = elements.map((element) => element.getBoundingClientRect());
    const slot = slots[index];
    const firstSlot = slots[0];
    const lastSlot = slots[slots.length - 1];
    if (!slot || !firstSlot || !lastSlot) return;

    const bounds = container.getBoundingClientRect();
    const startScroll = container.scrollLeft;
    const step = slot.width + (slots[1] ? slots[1].left - firstSlot.right : 0);
    const pinnedCount = tabs.filter((other) => other.pinned).length;
    let isDragging = false;
    let targetIndex = index;

    trackDrag(
      event,
      ({ dx, clientX }) => {
        if (!isDragging) {
          if (Math.abs(dx) <= MIN_DISTANCE) return;
          isDragging = true;
          setDraggedId(tab.id);
        }
        // The pointer as if nothing had been scrolled since the start.
        const x = clientX + container.scrollLeft - startScroll;
        const passed = slots.filter((other, i) => i !== index && other.left + other.width * PASSED_SHARE < x).length;
        targetIndex = clamp(passed, pinnedCount, tabs.length - 1);

        elements.forEach((element, i) => {
          element.style.transition = "none";
          if (i === index) {
            const center = clamp(x, firstSlot.left + slot.width / 2, lastSlot.right - slot.width / 2);
            element.style.transform = `translateX(${center - slot.left - slot.width / 2}px) scale(0.95)`;
            return;
          }
          const makesRoomLeft = i > index && i <= targetIndex;
          const makesRoomRight = i < index && i >= targetIndex;
          element.style.transform = makesRoomLeft
            ? `translateX(${-step}px)`
            : makesRoomRight
              ? `translateX(${step}px)`
              : "";
        });

        if (clientX < bounds.left + SCROLL_EDGE) container.scrollLeft -= SCROLL_STEP;
        else if (clientX > bounds.right - SCROLL_EDGE) container.scrollLeft += SCROLL_STEP;
      },
      {
        cursor: "grabbing",
        onEnd: () => {
          if (!isDragging) return;
          ignoreNextClick();
          const order = tabs.filter((other) => other.id !== tab.id).map((other) => other.id);
          order.splice(targetIndex, 0, tab.id);

          animate(elements, () => {
            flushSync(() => {
              setDraggedId(null);
              // The tabs themselves can have changed during the drag.
              const { tabs: current, setTabs } = useSessionStore.getState();
              const position = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
              setTabs([...current].sort((a, b) => position(a.id) - position(b.id)));
            });
            elements.forEach((element) => {
              element.style.transform = "";
              element.style.transition = "";
            });
          });
        },
      },
    );
  };

  return { draggedId, startDrag };
}
