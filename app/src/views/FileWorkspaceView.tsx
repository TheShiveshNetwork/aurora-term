import type { Tab } from "@aurora/types";
import { ArrowUpFromLine, FileText, FolderOpen, Search, SquareTerminal } from "lucide-react";
import { FileViewer } from "../components/editor/FileViewer";
import { Shortcut, WelcomeAction, WelcomePage } from "../components/layout/WelcomePage";
import { chooseFile, chooseFolder } from "../lib/navigation";

export function FileWorkspaceView({ tab }: { tab: Tab }) {
  if (tab.filePath) {
    return <FileViewer tabId={tab.id} filePath={tab.filePath} fileName={tab.name} />;
  }
  return (
    <WelcomePage
      title="Aurora Workspace"
      description={
        <>
          Open a file or folder to get started.
          <br />
          Your edits, commands, and AI actions will appear here.
        </>
      }
      actions={
        <>
          <WelcomeAction
            label="Open File"
            icon={<FileText size={24} />}
            shortcut="open-file"
            onClick={() => void chooseFile()}
          />
          <WelcomeAction
            label="Open Folder"
            icon={<FolderOpen size={24} />}
            shortcut="open-folder"
            onClick={() => void chooseFolder()}
          />
        </>
      }
      tips={[
        {
          icon: <Search size={16} />,
          text: (
            <>
              Press <Shortcut id="command-palette" /> to search for files and settings.
            </>
          ),
        },
        { icon: <ArrowUpFromLine size={16} />, text: "Drop files on the explorer to copy them into the project." },
        { icon: <SquareTerminal size={16} />, text: "Use the bar below to ask Aurora about your project." },
      ]}
    />
  );
}
