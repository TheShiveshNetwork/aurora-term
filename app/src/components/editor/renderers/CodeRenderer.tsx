import { type MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteLine, selectAll } from "@codemirror/commands";
import { linter } from "@codemirror/lint";
import { selectSelectionMatches } from "@codemirror/search";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { stickyScroll as stickyScrollExtension } from "@fazelstudio/codemirror-stickyscroll";
import { indentationMarkers } from "@replit/codemirror-indentation-markers";
import { AlertCircle, GitMerge, Loader, Maximize2, Minimize2 } from "lucide-react";
import { attachLanguageServer } from "../../../extensions/lsp/attach";
import {
  gotoDefinitionAt,
  lspCodeAction,
  lspFindReferences,
  lspFormatDocument,
  lspOrganizeImports,
  lspRenameSymbol,
  peekDefinition,
  type PeekResult,
} from "../../../extensions/lsp/client";
import { languageIdFromPath } from "../../../extensions/lsp/languageId";
import { useTauriEvent } from "../../../hooks/useTauriEvent";
import { getLanguageExtension } from "../../../lib/codeLang";
import { type EditorCommand, registerEditor } from "../../../lib/editorCommands";
import { centerFindNext, centerFindPrevious, centerOnRange } from "../../../lib/editorScroll";
import { errorMessage } from "../../../lib/errors";
import { formatContent } from "../../../lib/formatContent";
import { notifyError } from "../../../lib/notify";
import { pathsEqual } from "../../../lib/paths";
import { closeAllPopups } from "../../../lib/popups";
import { openFile, saveTab } from "../../../lib/tabs";
import { readTextFile } from "../../../lib/textFile";
import { useAppShellStore } from "../../../stores/useAppShellStore";
import { useSessionStore } from "../../../stores/useSessionStore";
import { useSettingsStore } from "../../../stores/useSettingsStore";
import {
  aiSuggestions,
  baseExtensions,
  fontSize,
  hasMergeConflicts,
  limitTooltips,
} from "../codeEditorSetup";
import { getLinterSource } from "../linterSources";
import { mergeConflictResolver } from "../mergeConflictExtension";
import { minimap } from "../minimapExtension";
import { PeekPanel } from "../PeekPanel";
import { SearchPanel } from "../SearchPanel";
import { slots, useAppearance, useSlot } from "../slots";

const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 40;

function getTab(tabId: string) {
  return useSessionStore.getState().tabs.find((tab) => tab.id === tabId);
}

/** Stores what the user types and selects in the tab, so that it outlives the editor. */
function syncToTab(tabId: string): Extension {
  return EditorView.updateListener.of((update) => {
    const { updateTab } = useSessionStore.getState();
    if (update.docChanged) {
      const fileContent = update.state.doc.toString();
      const dirty = fileContent !== getTab(tabId)?.savedContent;
      updateTab(tabId, { fileContent, dirty, ...(dirty && { everChanged: true }) });
    }
    if (update.selectionSet) {
      const { main } = update.state.selection;
      if (!main.empty) {
        updateTab(tabId, {
          selection: {
            startLine: update.state.doc.lineAt(main.from).number,
            endLine: update.state.doc.lineAt(main.to).number,
            text: update.state.sliceDoc(main.from, main.to),
          },
        });
      } else if (getTab(tabId)?.selection) {
        updateTab(tabId, { selection: null });
      }
    }
  });
}

/** Edits that were not saved yet stay; everything else comes from the disk. */
async function loadContent(tabId: string, filePath: string): Promise<string> {
  const tab = getTab(tabId);
  if (tab?.dirty && tab.fileContent !== undefined) return tab.fileContent;
  const { content, lineEnding } = await readTextFile(filePath);
  useSessionStore.getState().updateTab(tabId, {
    fileContent: content,
    savedContent: content,
    lineEnding,
    dirty: false,
  });
  return content;
}

interface CodeRendererProps {
  tabId: string;
  filePath: string;
}

/** Needs a `key` per file, because it keeps one editor for its whole life. */
export function CodeRenderer({ tabId, filePath }: CodeRendererProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const views = useMemo(() => (view ? [view] : []), [view]);
  const [error, setError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState<string | null>(null);
  const [peek, setPeek] = useState<PeekResult | null>(null);

  const updateTab = useSessionStore((s) => s.updateTab);
  const tab = useSessionStore((s) => s.tabs.find((candidate) => candidate.id === tabId));
  const content = tab?.fileContent;
  const hasConflicts = useMemo(() => content !== undefined && hasMergeConflicts(content), [content]);

  const {
    showMinimap,
    aiLiveSuggestions,
    indentMarkers,
    lspEnabled,
    stickyScroll,
    editorFontSize,
  } = useSettingsStore();
  const [zoom, setZoom] = useState(editorFontSize);
  const changeZoom = useCallback(
    (step: number) => setZoom((size) => Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size + step))),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    let editor: EditorView | undefined;
    let stopLimiting: (() => void) | undefined;

    Promise.all([loadContent(tabId, filePath), getLanguageExtension(filePath)])
      .then(([doc, language]) => {
        if (cancelled || !mountRef.current) return;
        editor = new EditorView({
          parent: mountRef.current,
          state: EditorState.create({
            doc,
            extensions: [
              baseExtensions,
              language,
              hasMergeConflicts(doc) ? mergeConflictResolver() : [],
              syncToTab(tabId),
            ],
          }),
        });
        stopLimiting = limitTooltips(editor);
        setView(editor);
      })
      .catch((reason) => {
        if (!cancelled) setError(errorMessage(reason));
      });

    return () => {
      cancelled = true;
      stopLimiting?.();
      editor?.destroy();
      setView(null);
    };
  }, [filePath, tabId]);

  useAppearance(views);
  useSlot(views, slots.minimap, useMemo(() => (showMinimap ? minimap : []), [showMinimap]));
  useSlot(views, slots.indentMarkers, useMemo(() => (indentMarkers ? indentationMarkers() : []), [indentMarkers]));
  useSlot(views, slots.fontSize, useMemo(() => fontSize(zoom), [zoom]));
  useSlot(
    views,
    slots.stickyScroll,
    useMemo(() => (stickyScroll ? stickyScrollExtension({ maxStickyLines: 4 }) : []), [stickyScroll]),
  );
  useSlot(
    views,
    slots.suggestions,
    useMemo(() => (aiLiveSuggestions ? aiSuggestions(filePath) : []), [aiLiveSuggestions, filePath]),
  );

  useEffect(() => {
    if (!view) return;
    const languageId = languageIdFromPath(filePath);
    if (languageId && lspEnabled) return attachLanguageServer(view, slots.language, languageId, filePath);

    let cancelled = false;
    getLinterSource(filePath.split(".").pop()?.toLowerCase() ?? "")
      .then((source) => {
        if (!cancelled) view.dispatch({ effects: slots.language.reconfigure(source ? linter(source) : []) });
      })
      .catch((reason) => console.warn(`Failed to load the linter for ${filePath}:`, reason));
    return () => {
      cancelled = true;
    };
  }, [view, filePath, lspEnabled]);

  useEffect(() => setZoom(editorFontSize), [editorFontSize]);
  useEffect(() => document.documentElement.style.setProperty("--editor-font-size", `${zoom}px`), [zoom]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const zoomByWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      changeZoom(event.deltaY < 0 ? 1 : -1);
    };
    // React adds passive listeners, which cannot stop the page zoom.
    mount.addEventListener("wheel", zoomByWheel, { passive: false });
    return () => mount.removeEventListener("wheel", zoomByWheel);
  }, [changeZoom]);

  const { scrollToLine, scrollToMatchStart = 0, scrollToMatchEnd = 0 } = tab ?? {};
  useEffect(() => {
    if (!view || scrollToLine === undefined) return;
    const { doc } = view.state;
    const line = doc.line(Math.min(Math.max(1, scrollToLine), doc.lines));
    centerOnRange(
      view,
      Math.min(line.from + scrollToMatchStart, line.to),
      Math.min(line.from + scrollToMatchEnd, line.to),
    );
    updateTab(tabId, { scrollToLine: undefined, scrollToMatchStart: undefined, scrollToMatchEnd: undefined });
  }, [view, scrollToLine, scrollToMatchStart, scrollToMatchEnd, tabId, updateTab]);

  const reloadFromDisk = useCallback(
    async (discardEdits: boolean) => {
      const keepsEdits = () => !discardEdits && getTab(tabId)?.dirty;
      if (!view || keepsEdits()) return;
      try {
        const { content: newContent, lineEnding } = await readTextFile(filePath);
        // The user can type or close the file while it is read.
        if (!view.dom.isConnected || keepsEdits()) return;
        updateTab(tabId, {
          fileContent: newContent,
          savedContent: newContent,
          lineEnding,
          dirty: false,
          missing: false,
        });
        if (newContent !== view.state.doc.toString()) {
          view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: newContent } });
        }
      } catch (reason) {
        console.warn(`Failed to reload ${filePath}:`, reason);
      }
    },
    [view, filePath, tabId, updateTab],
  );

  useTauriEvent<string>("file-content-changed", (path) => {
    if (pathsEqual(path, filePath)) void reloadFromDisk(false);
  });

  // The agent wrote the file, so its version wins.
  useEffect(() => {
    const refresh = (event: Event) => {
      const { path } = (event as CustomEvent<{ path: string }>).detail;
      if (pathsEqual(path, filePath)) void reloadFromDisk(true);
    };
    window.addEventListener("aurora-refresh-file", refresh);
    return () => window.removeEventListener("aurora-refresh-file", refresh);
  }, [filePath, reloadFromDisk]);

  useEffect(() => {
    if (!view) return;
    return registerEditor(tabId, (command) => {
      if (command === "zoom-in") changeZoom(1);
      else if (command === "zoom-out") changeZoom(-1);
      else if (command === "find") {
        const { from, to } = view.state.selection.main;
        setSearchText((shown) => (shown === null ? view.state.sliceDoc(from, to) : null));
      } else if (command === "peek-definition") void peekDefinition(view).then(setPeek).catch(notifyError);
      else void runInView(view, command, filePath).catch(notifyError);
    });
  }, [view, tabId, filePath, changeZoom]);

  useEffect(() => {
    if (!peek) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPeek(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [peek]);

  const showContextMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!view) return;
    // The commands of the menu work at the cursor.
    const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
    const { from, to } = view.state.selection.main;
    if (position !== null && (position < from || position > to)) {
      view.dispatch({ selection: { anchor: position } });
    }
    closeAllPopups();
    useAppShellStore.getState().setContextMenu({ x: event.clientX, y: event.clientY, source: "file", filePath });
  };

  const openMergeEditor = async () => {
    try {
      // The merge editor reads the file from the disk.
      if (tab?.dirty) await saveTab(tabId);
      updateTab(tabId, { type: "merge" });
    } catch (reason) {
      notifyError(reason);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-surface-container-low">
      {hasConflicts && (
        <div className="flex items-center justify-between px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 text-amber-200 select-none">
          <div className="flex items-center gap-2 text-xs">
            <AlertCircle size={14} className="text-amber-400" />
            <span>This file has git merge conflicts. Resolve them in the 3-Way Merge Editor for a better experience.</span>
          </div>
          <button
            onClick={openMergeEditor}
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-black font-semibold text-xs transition-all duration-200 cursor-pointer shadow-sm"
          >
            <GitMerge size={12} />
            <span>Open Merge Editor</span>
          </button>
        </div>
      )}
      <div className="flex-1 overflow-hidden w-full relative" onContextMenu={showContextMenu}>
        {!view && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-surface-container-low/80 backdrop-blur-sm z-20">
            <div className="flex flex-col items-center gap-2">
              <Loader size={24} className="animate-spin text-primary" />
              <span className="text-xs text-on-surface-variant">Loading file...</span>
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-surface-container-low/80 z-20">
            <div className="flex flex-col items-center gap-3 p-6 text-center">
              <AlertCircle size={32} className="text-error" />
              <span className="text-sm text-on-surface font-medium">Failed to load file</span>
              <span className="text-xs text-on-surface-variant">{error}</span>
            </div>
          </div>
        )}
        <div ref={mountRef} className="h-full w-full overflow-hidden [&_.cm-editor]:h-full" />
        {searchText !== null && view && (
          <SearchPanel
            view={view}
            onClose={() => setSearchText(null)}
            initialFindText={searchText}
            searchPanelCompartment={slots.search}
          />
        )}
        {peek && (
          <PeekPanel
            peek={peek}
            onClose={() => setPeek(null)}
            onNavigate={() => {
              openFile(peek.path, {
                lineNumber: peek.range.start.line + 1,
                matchStart: peek.range.start.character,
                matchEnd: peek.range.end.character,
              });
              setPeek(null);
            }}
          />
        )}
        <button
          onClick={() => useSettingsStore.setState({ showMinimap: !showMinimap })}
          className="absolute bottom-2 right-2 p-1 rounded transition-opacity hover:opacity-100 opacity-40 text-on-surface/50"
          title={showMinimap ? "Hide minimap" : "Show minimap"}
        >
          {showMinimap ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      </div>
    </div>
  );
}

type ViewCommand = Exclude<EditorCommand, "find" | "peek-definition" | "zoom-in" | "zoom-out">;

/** Runs the commands that only need the editor itself. */
async function runInView(view: EditorView, command: ViewCommand, filePath: string) {
  const { main } = view.state.selection;
  switch (command) {
    case "select-all":
      selectAll(view);
      break;
    case "paste":
      view.dispatch(view.state.replaceSelection(await navigator.clipboard.readText()));
      break;
    // Without a selection, these work on the whole line.
    case "copy":
    case "cut": {
      const { ranges } = view.state.selection;
      const selected = ranges.filter((range) => !range.empty);
      const lines = new Set(ranges.map(({ head }) => view.state.doc.lineAt(head).number));
      const text =
        selected.length > 0
          ? selected.map(({ from, to }) => view.state.sliceDoc(from, to)).join("\n")
          : `${[...lines].map((line) => view.state.doc.line(line).text).join("\n")}\n`;
      await navigator.clipboard.writeText(text);
      if (command === "copy") return;
      if (selected.length === 0) deleteLine(view);
      else view.dispatch(view.state.replaceSelection(""));
      break;
    }
    case "change-all-occurrences": {
      const word = main.empty ? view.state.wordAt(main.head) : null;
      if (word) view.dispatch({ selection: word });
      selectSelectionMatches(view);
      break;
    }
    case "find-next":
      centerFindNext(view);
      return;
    case "find-previous":
      centerFindPrevious(view);
      return;
    case "format":
      if (lspFormatDocument(view)) return;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: formatContent(view.state.doc.toString(), filePath) },
      });
      return;
    case "go-to-definition":
      await gotoDefinitionAt(view);
      return;
    case "find-references":
      lspFindReferences(view);
      return;
    case "rename-symbol":
      lspRenameSymbol(view);
      return;
    case "code-action":
      lspCodeAction(view);
      return;
    case "organize-imports":
      lspOrganizeImports(view);
      return;
  }
  view.focus();
}
