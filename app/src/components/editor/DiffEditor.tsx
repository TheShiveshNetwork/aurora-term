import { type CSSProperties, useEffect, useRef, useState } from "react";
import { MergeView } from "@codemirror/merge";
import type { EditorView } from "@codemirror/view";
import { useSplitRatio } from "../../hooks/useSplitRatio";
import { getLanguageExtension } from "../../lib/codeLang";
import { notifyError } from "../../lib/notify";
import { readOnlySetup, syncScroll } from "./compareSetup";
import { PathBreadcrumb } from "./PathBreadcrumb";
import { useAppearance } from "./slots";

interface DiffEditorProps {
  filePath: string;
  oldContent: string;
  newContent: string;
  oldLabel: string;
  newLabel: string;
  commitHash?: string;
  onOpenFile?: (path: string) => void;
}

/** Compares two versions of a file side by side. */
export function DiffEditor({
  filePath,
  oldContent,
  newContent,
  oldLabel,
  newLabel,
  commitHash,
  onOpenFile,
}: DiffEditorProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [views, setViews] = useState<EditorView[]>([]);
  const { ratio, onMouseDown } = useSplitRatio("x", 0.1);
  useAppearance(views);

  useEffect(() => {
    let cancelled = false;
    let merge: MergeView | undefined;
    let stopSync: (() => void) | undefined;

    getLanguageExtension(filePath)
      .then((language) => {
        if (cancelled || !mountRef.current) return;
        const extensions = [readOnlySetup, language];
        merge = new MergeView({
          a: { doc: oldContent, extensions },
          b: { doc: newContent, extensions },
          parent: mountRef.current,
          orientation: "a-b",
          highlightChanges: true,
          collapseUnchanged: { margin: 3, minSize: 4 },
        });
        stopSync = syncScroll(merge.a, merge.b);
        setViews([merge.a, merge.b]);
      })
      .catch(notifyError);

    return () => {
      cancelled = true;
      stopSync?.();
      merge?.destroy();
      setViews([]);
    };
  }, [filePath, oldContent, newContent]);

  const split: CSSProperties & { "--split": string } = { "--split": `${ratio * 100}%` };
  const labelClass =
    "min-w-0 h-[26px] flex items-center px-3 bg-black/[0.12] font-mono text-[10px] text-[rgba(232,234,240,0.28)]";

  return (
    <div className="h-full w-full min-h-0 flex flex-col overflow-hidden" style={split}>
      <div className="py-2">
        <PathBreadcrumb filePath={filePath} commitHash={commitHash} onOpenFile={onOpenFile} />
      </div>

      <div className="flex shrink-0 border-b border-[rgba(232,234,240,0.06)]">
        <div className={`${labelClass} shrink-0 border-r border-[rgba(232,234,240,0.07)]`} style={{ width: "var(--split)" }}>
          {oldLabel}
        </div>
        <div className={`${labelClass} flex-1`}>{newLabel}</div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden relative">
        <div ref={mountRef} className="aurora-diff h-full w-full" />
        <div className="aurora-diff-resizer" onMouseDown={onMouseDown} />
      </div>
    </div>
  );
}
