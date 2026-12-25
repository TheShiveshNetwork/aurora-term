import { basicSetup } from "codemirror";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { minimap } from "./minimapExtension";
import { slots } from "./slots";

/** For the editors that compare files. They follow the settings with `useAppearance`. */
export const compareSetup: Extension = [basicSetup, minimap, slots.theme.of([]), slots.wordWrap.of([])];

export const readOnlySetup: Extension = [
  compareSetup,
  EditorView.editable.of(false),
  EditorState.readOnly.of(true),
];

/** Keeps two editors at the same position. */
export function syncScroll(first: EditorView, second: EditorView): () => void {
  const listeners = new AbortController();
  let locked = false;

  const follow = (from: HTMLElement, to: HTMLElement) => () => {
    if (locked) return;
    const maxTop = from.scrollHeight - from.clientHeight;
    const maxLeft = from.scrollWidth - from.clientWidth;
    // Otherwise the other editor would answer with its own event.
    locked = true;
    if (maxTop > 0) to.scrollTop = (from.scrollTop / maxTop) * (to.scrollHeight - to.clientHeight);
    if (maxLeft > 0) to.scrollLeft = (from.scrollLeft / maxLeft) * (to.scrollWidth - to.clientWidth);
    requestAnimationFrame(() => {
      locked = false;
    });
  };
  const options = { passive: true, signal: listeners.signal };
  first.scrollDOM.addEventListener("scroll", follow(first.scrollDOM, second.scrollDOM), options);
  second.scrollDOM.addEventListener("scroll", follow(second.scrollDOM, first.scrollDOM), options);
  return () => listeners.abort();
}
