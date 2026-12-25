import { type RefObject, useEffect, useState } from "react";

const WHEEL_SPEED = 0.85;

/** Scrolls the tab bar with the wheel, and tells to which sides it can go on. */
export function useTabScroll(containerRef: RefObject<HTMLElement | null>, tabCount: number) {
  const [canScroll, setCanScroll] = useState({ left: false, right: false });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const left = container.scrollLeft > 1;
      const right = container.scrollLeft < container.scrollWidth - container.clientWidth - 1;
      setCanScroll((current) => (current.left === left && current.right === right ? current : { left, right }));
    };
    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY === 0 || container.scrollWidth <= container.clientWidth) return;
      event.preventDefault();
      container.scrollLeft += event.deltaY * WHEEL_SPEED;
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    container.addEventListener("scroll", measure);
    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      observer.disconnect();
      container.removeEventListener("scroll", measure);
      container.removeEventListener("wheel", handleWheel);
    };
  }, [containerRef, tabCount]);

  return canScroll;
}
