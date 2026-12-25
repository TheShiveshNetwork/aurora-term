import { useMemo, useState, type MouseEvent } from "react";
import { AlertCircle, CheckSquare, Eye, FileDiff, Plus, Square, Trash2, Undo2, X } from "lucide-react";
import { useDragResize } from "../../hooks/useDragResize";
import { showTabFromGit } from "../../lib/gitWindow";
import { system, type GitStatusEntry } from "../../lib/ipc";
import { notifyError } from "../../lib/notify";
import { baseName, joinPath } from "../../lib/paths";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { IconButton } from "../ui/IconButton";
import { MenuView, MenuViewItem, MenuViewSeparator } from "../ui/MenuView";
import { BranchCheckoutDialog } from "./BranchCheckoutDialog";
import { BranchDialog, type BranchDialogRequest } from "./BranchDialog";
import { BranchesSection } from "./BranchesSection";
import { ChangesDiffView } from "./ChangesDiffView";
import { FileDiffPane } from "./FileDiffPane";
import { FileSection } from "./FileSection";
import { hasUnstagedChanges, isStaged, isUntracked } from "./fileStatus";
import { GitToolbar } from "./GitToolbar";
import { GitTree } from "./GitTree";
import { SectionHeader } from "./SectionHeader";
import { useBranchSelection } from "./useBranchSelection";
import { useGitActions } from "./useGitActions";
import { useRepository } from "./useRepository";

const SECTION_SIZE = { edge: "bottom", min: 28, max: 600, initial: 160 } as const;
const CONFLICT_MARKERS = ["<<<<<<<", "=======", ">>>>>>>"];

type DiffTarget = { path: string; isStaged: boolean } | "all changes";

/** Mount it with `key={cwd}`: its state belongs to one repository. */
export function GitView({ cwd }: { cwd: string }) {
  const { status, branches, error, refresh, refreshStatus } = useRepository(cwd);
  const actions = useGitActions({ cwd, refresh, refreshStatus });
  const selection = useBranchSelection(cwd, branches ?? []);

  const [commitMessage, setCommitMessage] = useState("");
  const [isCommitting, setIsCommitting] = useState(false);
  const [diffTarget, setDiffTarget] = useState<DiffTarget | null>(null);
  const [branchDialog, setBranchDialog] = useState<BranchDialogRequest | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [filesToDiscard, setFilesToDiscard] = useState<GitStatusEntry[]>([]);
  const [fileMenu, setFileMenu] = useState<{ x: number; y: number; file: GitStatusEntry; isStaged: boolean } | null>(null);

  const leftPanel = useDragResize({ edge: "right", min: 180, max: 500, initial: 300 });
  const branchesSection = useDragResize(SECTION_SIZE);
  const stagedSection = useDragResize(SECTION_SIZE);
  const historyPanel = useDragResize({ edge: "top", min: 28, max: 800, initial: 200 });

  const staged = useMemo(() => status?.filter(isStaged) ?? null, [status]);
  const changed = useMemo(() => status?.filter(hasUnstagedChanges) ?? null, [status]);
  const current = branches?.find((branch) => branch.current);
  const currentBranch = current?.name ?? "HEAD";
  const canCommit = !isCommitting && commitMessage.trim() !== "" && Boolean(staged?.length);

  const commit = async () => {
    if (!canCommit) return;
    setIsCommitting(true);
    if (await actions.commit(commitMessage.trim())) setCommitMessage("");
    setIsCommitting(false);
  };

  const discard = () => {
    const paths = (files: GitStatusEntry[]) => files.map(({ path }) => path);
    void actions.discard(
      paths(filesToDiscard.filter((file) => !isUntracked(file))),
      paths(filesToDiscard.filter(isUntracked)),
    );
    setFilesToDiscard([]);
  };

  const openFile = async (path: string) => {
    const filePath = joinPath(cwd, path);
    // A file that cannot be read is opened anyway, and its tab shows why.
    const content = await system.readFileContent(filePath).catch(() => "");
    const isMerge = CONFLICT_MARKERS.every((marker) => content.includes(marker));
    const name = baseName(path);
    await showTabFromGit({ type: isMerge ? "merge" : "file", name: isMerge ? `Merge: ${name}` : name, filePath, cwd });
  };

  const openStagedDiff = async () => {
    const diffContent = await system.gitDiffStaged(cwd);
    await showTabFromGit({ type: "diff", name: "Staged changes", diffContent });
  };

  const openCheckoutDialog = () => {
    setIsCheckoutOpen(true);
    void actions.prune().then(refresh);
  };

  const openFileMenu = (file: GitStatusEntry, isStagedFile: boolean, event: MouseEvent) => {
    event.preventDefault();
    setFileMenu({ x: event.clientX, y: event.clientY, file, isStaged: isStagedFile });
  };

  const fromFileMenu = (action: (file: GitStatusEntry) => void) => () => {
    setFileMenu(null);
    if (fileMenu) action(fileMenu.file);
  };

  if (error && !status) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-surface-container-low gap-3">
        <AlertCircle size={28} className="text-error" />
        <span className="text-sm text-on-surface-variant">{error}</span>
        <Button variant="secondary" size="sm" onClick={refresh}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full min-h-0 bg-surface-container-low select-none">
      <GitToolbar branches={branches} current={current} actions={actions} onRefresh={refresh} />

      <div className="flex flex-1 min-h-0">
        <div style={{ width: leftPanel.size }} className="flex flex-col shrink-0 min-h-0 overflow-hidden border-r border-outline-variant">
          <div className="flex flex-col min-h-7" style={{ height: branchesSection.size }}>
            <BranchesSection
              branches={branches}
              currentBranch={currentBranch}
              selected={selection.selected}
              actions={actions}
              onToggle={selection.toggle}
              onCheckout={openCheckoutDialog}
              onDialog={setBranchDialog}
            />
          </div>
          <RowResizeHandle onMouseDown={branchesSection.onMouseDown} />

          <div className="flex flex-col min-h-7 overflow-hidden" style={{ height: stagedSection.size }}>
            <FileSection
              label="Staged"
              emptyText="No staged changes"
              files={staged}
              headerActions={
                <>
                  <IconButton
                    title="Open Staged Changes"
                    onClick={() => openStagedDiff().catch(notifyError)}
                    size="small"
                  >
                    <FileDiff />
                  </IconButton>
                  <IconButton
                    title="Unstage All"
                    onClick={() => actions.unstage((staged ?? []).map(({ path }) => path))}
                    size="small"
                  >
                    <X />
                  </IconButton>
                </>
              }
              rowActions={({ path }) => (
                <IconButton title="Unstage" onClick={() => actions.unstage([path])} size="small"><X /></IconButton>
              )}
              onSelect={({ path }) => setDiffTarget({ path, isStaged: true })}
              onOpenFile={({ path }) => openFile(path).catch(notifyError)}
              onContextMenu={(file, event) => openFileMenu(file, true, event)}
            />
          </div>
          <RowResizeHandle onMouseDown={stagedSection.onMouseDown} />

          <div className="flex-1 flex flex-col min-h-7 overflow-hidden">
            <FileSection
              label="Changes"
              emptyText="No changes"
              files={changed}
              headerActions={
                <>
                  <IconButton
                    title="Open Changes"
                    onClick={() => setDiffTarget("all changes")}
                    size="small"
                  >
                    <FileDiff />
                  </IconButton>
                  <IconButton
                    title="Discard All Changes"
                    onClick={() => setFilesToDiscard(changed ?? [])}
                    size="small"
                  >
                    <Undo2 />
                  </IconButton>
                  <IconButton
                    title="Stage All Changes"
                    onClick={() => actions.stage((changed ?? []).map(({ path }) => path))}
                    size="small"
                  >
                    <Plus />
                  </IconButton>
                </>
              }
              rowActions={(file) => (
                <>
                  <IconButton
                    title={isUntracked(file) ? "Delete File" : "Discard Changes"}
                    onClick={() => setFilesToDiscard([file])}
                    size="small"
                  >
                    {isUntracked(file) ? <Trash2 /> : <Undo2 />}
                  </IconButton>
                  <IconButton title="Stage" onClick={() => actions.stage([file.path])} size="small"><Plus /></IconButton>
                </>
              )}
              onSelect={({ path }) => setDiffTarget({ path, isStaged: false })}
              onOpenFile={({ path }) => openFile(path).catch(notifyError)}
              onContextMenu={(file, event) => openFileMenu(file, false, event)}
            />
          </div>
        </div>

        <div
          onMouseDown={leftPanel.onMouseDown}
          className="w-[2px] shrink-0 cursor-col-resize transition-colors hover:bg-primary/30"
        />

        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-outline-variant shrink-0">
            <input
              value={commitMessage}
              onChange={(event) => setCommitMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void commit();
              }}
              placeholder={staged?.length ? "Commit message…" : "Stage changes to commit…"}
              className="flex-1 bg-transparent outline-none text-[13px] text-on-surface placeholder:text-white/25 select-text"
            />
            <Button onClick={commit} disabled={!canCommit} size="sm">
              Commit to {currentBranch}
            </Button>
          </div>

          {diffTarget === "all changes" && (
            <div className="flex-1 min-h-0 overflow-hidden">
              <ChangesDiffView
                files={changed ?? []}
                cwd={cwd}
                onClose={() => setDiffTarget(null)}
                onOpenFile={(path) => openFile(path).catch(notifyError)}
              />
            </div>
          )}
          {diffTarget && diffTarget !== "all changes" && (
            <FileDiffPane
              key={`${diffTarget.isStaged}:${diffTarget.path}`}
              cwd={cwd}
              path={diffTarget.path}
              isStaged={diffTarget.isStaged}
              status={status}
              onOpenFile={() => openFile(diffTarget.path).catch(notifyError)}
              onClose={() => setDiffTarget(null)}
            />
          )}
          {diffTarget && <RowResizeHandle onMouseDown={historyPanel.onMouseDown} />}

          <div
            className={`${diffTarget ? "shrink-0" : "flex-1 min-h-0"} border-t border-outline-variant flex flex-col overflow-hidden`}
            style={{ height: diffTarget ? historyPanel.size : undefined }}
          >
            <SectionHeader label="Commit History" />
            <GitTree variant="expanded" cwd={cwd} branchNames={selection.selected} />
          </div>
        </div>
      </div>

      {fileMenu && (
        <MenuView variant="rightclick" open onClose={() => setFileMenu(null)} anchorX={fileMenu.x} anchorY={fileMenu.y}>
          {fileMenu.isStaged ? (
            <MenuViewItem variant="rightclick" onClick={fromFileMenu(({ path }) => actions.unstage([path]))} icon={<Square size={12} />}>
              Unstage
            </MenuViewItem>
          ) : (
            <>
              <MenuViewItem variant="rightclick" onClick={fromFileMenu(({ path }) => actions.stage([path]))} icon={<CheckSquare size={12} />}>
                Stage
              </MenuViewItem>
              <MenuViewItem
                variant="rightclick"
                danger
                onClick={fromFileMenu((file) => setFilesToDiscard([file]))}
                icon={isUntracked(fileMenu.file) ? <Trash2 size={12} /> : <Undo2 size={12} />}
              >
                {isUntracked(fileMenu.file) ? "Delete file" : "Discard changes"}
              </MenuViewItem>
            </>
          )}
          <MenuViewSeparator />
          <MenuViewItem
            variant="rightclick"
            onClick={fromFileMenu(({ path }) => setDiffTarget({ path, isStaged: fileMenu.isStaged }))}
            icon={<Eye size={12} />}
          >
            View diff
          </MenuViewItem>
        </MenuView>
      )}

      <ConfirmDialog
        open={filesToDiscard.length > 0}
        title="Discard Changes"
        description={`${
          filesToDiscard.length === 1 ? `Discard the changes of "${filesToDiscard[0]?.path}"?` : `Discard the changes of ${filesToDiscard.length} files?`
        } New files are deleted. This cannot be undone.`}
        confirmLabel="Discard"
        variant="danger"
        onConfirm={discard}
        onCancel={() => setFilesToDiscard([])}
      />
      {branchDialog && (
        <BranchDialog
          key={`${branchDialog.kind}:${branchDialog.branch}`}
          request={branchDialog}
          branches={branches ?? []}
          currentBranch={currentBranch}
          actions={actions}
          onClose={() => setBranchDialog(null)}
        />
      )}
      {isCheckoutOpen && (
        <BranchCheckoutDialog
          branches={branches ?? []}
          onCheckout={(branch) => {
            setIsCheckoutOpen(false);
            void actions.checkout(branch);
          }}
          onCancel={() => setIsCheckoutOpen(false)}
        />
      )}
    </div>
  );
}

function RowResizeHandle({ onMouseDown }: { onMouseDown: (event: MouseEvent) => void }) {
  return (
    <div onMouseDown={onMouseDown} className="shrink-0 h-1 cursor-row-resize transition-colors hover:bg-primary/20 relative z-10" />
  );
}
