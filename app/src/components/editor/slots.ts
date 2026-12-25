import { useEffect, useMemo } from "react";
import { Compartment, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { notifyError } from "../../lib/notify";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { getEditorTheme } from "./editorThemes";

/** The parts of the editors that can change while they are open. */
export const slots = {
  theme: new Compartment(),
  wordWrap: new Compartment(),
  fontSize: new Compartment(),
  minimap: new Compartment(),
  indentMarkers: new Compartment(),
  stickyScroll: new Compartment(),
  suggestions: new Compartment(),
  search: new Compartment(),
  /** The language server, or a simple linter for files without one. */
  language: new Compartment(),
};

/** Puts an extension into a slot of the editors, now and each time it changes. */
export function useSlot(views: EditorView[], slot: Compartment, extension: Extension) {
  useEffect(() => {
    for (const view of views) view.dispatch({ effects: slot.reconfigure(extension) });
  }, [views, slot, extension]);
}

/** Shows the editors with the theme and the word wrap from the settings. */
export function useAppearance(views: EditorView[]) {
  const editorTheme = useSettingsStore((s) => s.editorTheme);
  const wordWrap = useSettingsStore((s) => s.wordWrap);
  useSlot(views, slots.wordWrap, useMemo(() => (wordWrap ? EditorView.lineWrapping : []), [wordWrap]));

  useEffect(() => {
    let cancelled = false;
    getEditorTheme(editorTheme)
      .then((theme) => {
        if (cancelled) return;
        for (const view of views) view.dispatch({ effects: slots.theme.reconfigure(theme) });
      })
      .catch(notifyError);
    return () => {
      cancelled = true;
    };
  }, [views, editorTheme]);
}
