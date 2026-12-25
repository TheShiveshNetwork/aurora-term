import { useEffect, useRef, useState } from "react";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { AlertCircle, Check } from "lucide-react";
import { useSplitRatio } from "../../hooks/useSplitRatio";
import { getLanguageExtension } from "../../lib/codeLang";
import { errorMessage } from "../../lib/errors";
import { countConflicts, splitConflicts } from "../../lib/mergeConflicts";
import { notifyError } from "../../lib/notify";
import { type LineEnding, readTextFile, writeTextFile } from "../../lib/textFile";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { compareSetup, readOnlySetup, syncScroll } from "./compareSetup";
import { mergeConflictResolver } from "./mergeConflictExtension";
import { PathBreadcrumb } from "./PathBreadcrumb";
import { useAppearance } from "./slots";

interface MergeEditorProps {
  filePath: string;
  onClose: () => void;
}

/** Shows both sides of a file with conflicts, and the result below them. */
export function MergeEditor({ filePath, onClose }: MergeEditorProps) {
  const oursRef = useRef<HTMLDivElement>(null);
  const theirsRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const [views, setViews] = useState<EditorView[]>([]);
  const [lineEnding, setLineEnding] = useState<LineEnding>("\n");
  const [conflictCount, setConflictCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [confirmsSave, setConfirmsSave] = useState(false);
  const { ratio, onMouseDown } = useSplitRatio("y");
  useAppearance(views);

  useEffect(() => {
    let cancelled = false;
    let editors: EditorView[] = [];
    let stopSync: (() => void) | undefined;

    Promise.all([readTextFile(filePath), getLanguageExtension(filePath)])
      .then(([file, language]) => {
        if (cancelled || !oursRef.current || !theirsRef.current || !resultRef.current) return;
        const { ours, theirs } = splitConflicts(file.content);
        const oursView = new EditorView({
          parent: oursRef.current,
          state: EditorState.create({ doc: ours, extensions: [readOnlySetup, language] }),
        });
        const theirsView = new EditorView({
          parent: theirsRef.current,
          state: EditorState.create({ doc: theirs, extensions: [readOnlySetup, language] }),
        });
        const resultView = new EditorView({
          parent: resultRef.current,
          state: EditorState.create({
            doc: file.content,
            extensions: [
              compareSetup,
              language,
              mergeConflictResolver(),
              EditorView.updateListener.of((update) => {
                if (update.docChanged) setConflictCount(countConflicts(update.state.doc.toString()));
              }),
            ],
          }),
        });
        stopSync = syncScroll(oursView, theirsView);
        editors = [resultView, oursView, theirsView];
        setViews(editors);
        setLineEnding(file.lineEnding);
        setConflictCount(countConflicts(file.content));
      })
      .catch((reason) => {
        if (!cancelled) setError(errorMessage(reason));
      });

    return () => {
      cancelled = true;
      stopSync?.();
      editors.forEach((editor) => editor.destroy());
      setViews([]);
    };
  }, [filePath]);

  const [resultView] = views;
  const save = async () => {
    if (!resultView) return;
    try {
      await writeTextFile(filePath, { content: resultView.state.doc.toString(), lineEnding });
      onClose();
    } catch (reason) {
      notifyError(reason);
    }
  };

  const paneClass = "flex-1 min-h-0 overflow-hidden [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto";
  const titleClass =
    "px-3 py-0.5 bg-white/[0.01] border-b border-white/[0.04] text-[10px] font-mono tracking-wider select-none shrink-0";

  return (
    <div className="h-full w-full flex flex-col min-h-0 overflow-hidden bg-surface-container-low text-foreground relative">
      <div className="flex items-center justify-between pr-2 py-2 bg-white/[0.02] select-none shrink-0">
        <div className="flex items-center gap-3">
          <PathBreadcrumb filePath={filePath} />
          {resultView &&
            (conflictCount > 0 ? (
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 text-xs border border-red-500/20">
                <AlertCircle size={12} />
                <span>{conflictCount} conflict(s) remaining</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-xs border border-emerald-500/20">
                <Check size={12} />
                <span>Conflicts resolved! Ready to merge.</span>
              </div>
            ))}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Abort
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={!resultView}
            onClick={() => (conflictCount > 0 ? setConfirmsSave(true) : void save())}
          >
            Complete Merge
          </Button>
        </div>
      </div>

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="flex min-h-[80px] border-b border-white/[0.06]" style={{ flex: `${ratio} 1 0` }}>
          <div className="flex-1 flex flex-col min-w-0 border-r border-white/[0.06]">
            <div className={`${titleClass} text-blue-400`}>Current Changes (Ours)</div>
            <div ref={oursRef} className={paneClass} />
          </div>
          <div className="flex-1 flex flex-col min-w-0">
            <div className={`${titleClass} text-purple-400`}>Incoming Changes (Theirs)</div>
            <div ref={theirsRef} className={paneClass} />
          </div>
        </div>

        <div
          className="shrink-0 h-1 relative z-10 cursor-row-resize select-none transition-colors hover:bg-[rgba(79,140,255,0.15)] active:bg-[rgba(79,140,255,0.35)]"
          onMouseDown={onMouseDown}
        />

        <div className="flex flex-col min-h-[80px]" style={{ flex: `${1 - ratio} 1 0` }}>
          <div className={`${titleClass} text-emerald-400`}>Result / Merged Output</div>
          <div ref={resultRef} className={paneClass} />
        </div>
      </div>

      {!resultView && (
        <div className="absolute inset-0 top-12 flex flex-col items-center justify-center gap-4 bg-surface-container-low text-sm text-on-surface-variant">
          {error ?? (
            <>
              <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              Loading conflicted file...
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmsSave}
        title="Save with conflicts?"
        description={`There are still ${conflictCount} conflict marker(s) in the file.`}
        confirmLabel="Save anyway"
        onConfirm={() => {
          setConfirmsSave(false);
          void save();
        }}
        onCancel={() => setConfirmsSave(false)}
      />
    </div>
  );
}
