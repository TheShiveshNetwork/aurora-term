import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completeAnyWord,
  completionKeymap,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { lintGutter, lintKeymap } from "@codemirror/lint";
import { highlightSelectionMatches } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  tooltips,
} from "@codemirror/view";
import { ai } from "../../lib/ipc";
import { workspaceDirectory } from "../../lib/workspace";
import { inlineCompletion } from "./aiExtensions";
import { slots } from "./slots";

export const baseExtensions: Extension = [
  lineNumbers(),
  highlightActiveLineGutter(),
  foldGutter(),
  highlightSpecialChars(),
  history(),
  drawSelection(),
  dropCursor(),
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of((event) => event.altKey),
  indentOnInput(),
  syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
  bracketMatching(),
  closeBrackets(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  tooltips({ tooltipSpace: (view) => view.dom.getBoundingClientRect() }),
  autocompletion({ activateOnTyping: true, maxRenderedOptions: 12 }),
  EditorState.languageData.of(() => [{ autocomplete: completeAnyWord }]),
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...historyKeymap,
    ...foldKeymap,
    ...completionKeymap,
    indentWithTab,
  ]),
  lintGutter(),
  keymap.of(lintKeymap),
  Object.values(slots).map((slot) => slot.of([])),
];

export function fontSize(pixels: number): Extension {
  const size = { fontSize: `${pixels}px` };
  return EditorView.theme({
    ".cm-content": size,
    ".cm-gutters": size,
    ".cm-scroller": size,
    ".cm-stickyscroll-container": size,
  });
}

export function aiSuggestions(filePath: string): Extension {
  return inlineCompletion({
    delay: 600,
    fetchFn: async (state) => {
      const textBefore = state.sliceDoc(0, state.selection.main.head);
      if (!textBefore.trim()) return "";
      const language = filePath.split(".").pop() ?? "";
      const { completion } = await ai.inlineComplete(textBefore, language, workspaceDirectory());
      return completion ?? "";
    },
  });
}

/** Keeps the tooltips smaller than the editor. */
export function limitTooltips(view: EditorView): () => void {
  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight, style } = view.dom;
    style.setProperty("--editor-tooltip-maxw", `${Math.max(220, clientWidth - 24)}px`);
    style.setProperty("--editor-tooltip-maxh", `${Math.max(160, clientHeight - 16)}px`);
  });
  observer.observe(view.dom);
  return () => observer.disconnect();
}

export function hasMergeConflicts(text: string): boolean {
  return /^<<<<<<< .+/m.test(text) && /^>>>>>>> .+/m.test(text);
}
