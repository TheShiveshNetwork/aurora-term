import { useEffect, useMemo, useRef, useState } from "react";
import { EditorState, type Extension, type Range } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  lineNumbers,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { layoutDiff } from "../../lib/diffLayout";
import { readOnlySetup } from "./compareSetup";
import { PathBreadcrumb } from "./PathBreadcrumb";
import { useAppearance } from "./slots";

const LINE_CLASSES: Record<string, string> = {
  "+": "aurora-diff-add",
  "-": "aurora-diff-del",
  "@": "aurora-diff-hdr",
  "…": "aurora-collapsed",
};

function colorVisibleLines(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    for (let position = from; position <= to; ) {
      const line = view.state.doc.lineAt(position);
      const className = LINE_CLASSES[line.text.charAt(0)];
      if (className) ranges.push(Decoration.line({ class: className }).range(line.from));
      position = line.to + 1;
    }
  }
  return Decoration.set(ranges, true);
}

const lineColors = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = colorVisibleLines(view);
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = colorVisibleLines(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

interface CommitDiffViewProps {
  /** In the unified format of git. */
  diff: string;
  commitHash: string;
  filePath?: string;
  showBreadcrumb?: boolean;
  /** Hides long unchanged parts until they are clicked. */
  collapsible?: boolean;
  onOpenFile?: (filePath: string) => void;
}

export function CommitDiffView({
  diff,
  commitHash,
  filePath = "",
  showBreadcrumb = true,
  collapsible = false,
  onOpenFile,
}: CommitDiffViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [views, setViews] = useState<EditorView[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const lines = useMemo(() => layoutDiff(diff, collapsible ? expanded : undefined), [diff, collapsible, expanded]);
  useAppearance(views);

  useEffect(() => setExpanded(new Set()), [diff]);

  useEffect(() => {
    if (!mountRef.current) return;

    const expandOnClick: Extension = EditorView.domEventHandlers({
      mousedown: (event, view) => {
        const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (position === null) return false;
        const start = lines[view.state.doc.lineAt(position).number - 1]?.collapsed;
        if (start === undefined) return false;
        event.preventDefault();
        setExpanded((previous) => new Set(previous).add(start));
        return true;
      },
    });

    const view = new EditorView({
      parent: mountRef.current,
      state: EditorState.create({
        doc: lines.map((line) => line.text).join("\n"),
        extensions: [
          readOnlySetup,
          lineColors,
          lineNumbers({ formatNumber: (number) => String(lines[number - 1]?.fileLine ?? "") }),
          expandOnClick,
        ],
      }),
    });
    setViews([view]);
    return () => {
      view.destroy();
      setViews([]);
    };
  }, [lines]);

  return (
    <div className="h-full w-full min-h-0 flex flex-col bg-surface-container-low">
      {showBreadcrumb && (
        <div className="py-2">
          <PathBreadcrumb filePath={filePath} commitHash={commitHash} onOpenFile={onOpenFile} />
        </div>
      )}
      <div
        ref={mountRef}
        className="flex-1 min-h-0 overflow-hidden [&_.cm-editor]:h-full [&_.cm-scroller]:overflow-auto"
      />
    </div>
  );
}
