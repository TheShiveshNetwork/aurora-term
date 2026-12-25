interface DragMove {
  dx: number;
  dy: number;
  clientX: number;
  clientY: number;
}

/**
 * Follows the mouse from a `mousedown` until the button is released.
 * `cursor` applies to the whole window meanwhile.
 */
export function trackDrag(
  start: { clientX: number; clientY: number },
  onMove: (move: DragMove) => void,
  { cursor, onEnd }: { cursor?: string; onEnd?: (event: MouseEvent) => void } = {},
) {
  const listeners = new AbortController();
  const { body } = document;
  if (cursor) body.style.cursor = cursor;
  body.style.userSelect = "none";

  window.addEventListener(
    "mousemove",
    ({ clientX, clientY }) =>
      onMove({ dx: clientX - start.clientX, dy: clientY - start.clientY, clientX, clientY }),
    { signal: listeners.signal },
  );
  window.addEventListener(
    "mouseup",
    (event) => {
      listeners.abort();
      body.style.cursor = "";
      body.style.userSelect = "";
      onEnd?.(event);
    },
    { signal: listeners.signal },
  );
}
