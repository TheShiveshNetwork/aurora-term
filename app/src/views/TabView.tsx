import type { Tab } from "@aurora/types";
import { CommitDiffView } from "../components/editor/CommitDiffView";
import { DiffWorkspaceView } from "../components/editor/DiffWorkspaceView";
import { MergeEditor } from "../components/editor/MergeEditor";
import { GitView } from "../components/git/GitView";
import { discardTab, openFile } from "../lib/tabs";
import { FileWorkspaceView } from "./FileWorkspaceView";
import { TerminalWorkspaceView } from "./TerminalWorkspaceView";

interface TabViewProps {
  tab: Tab;
  isActive: boolean;
  /** The folder that git commands run in. */
  gitDirectory: string;
}

/** The content of one tab. */
export function TabView({ tab, isActive, gitDirectory }: TabViewProps) {
  switch (tab.type) {
    case "terminal":
      return <TerminalWorkspaceView sessionId={tab.id} isVisible={isActive} />;
    case "file":
      return <FileWorkspaceView tab={tab} />;
    case "git":
      return <GitView key={gitDirectory} cwd={gitDirectory} />;
    case "merge":
      return tab.filePath && <MergeEditor filePath={tab.filePath} onClose={() => discardTab(tab.id)} />;
    case "diff":
      return tab.diffContent ? (
        <CommitDiffView
          diff={tab.diffContent}
          commitHash={tab.diffCommitHash ?? ""}
          filePath={tab.filePath}
          collapsible
          onOpenFile={openFile}
        />
      ) : (
        <DiffWorkspaceView tab={tab} onOpenFile={openFile} />
      );
  }
}
