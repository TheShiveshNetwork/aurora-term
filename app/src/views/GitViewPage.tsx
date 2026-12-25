import { GitBranch } from "lucide-react";
import { useState } from "react";
import { GitView } from "../components/git/GitView";
import { WindowControls } from "../components/ui/WindowControls";
import { useAppConfig } from "../hooks/useAppConfig";
import { useTauriEvent } from "../hooks/useTauriEvent";
import { type GitWindowProject, setGitWindowProject, SHOW_PROJECT_EVENT } from "../lib/gitWindow";
import { baseName } from "../lib/paths";

function initialProject(): string {
  const query = new URLSearchParams(window.location.search);
  const projectDir = query.get("projectDir") ?? "";
  setGitWindowProject({ projectDir, opener: query.get("opener") ?? "main" });
  return projectDir;
}

/** The content of the git window. */
export default function GitViewPage() {
  useAppConfig();
  const [projectDir, setProjectDir] = useState(initialProject);
  useTauriEvent<GitWindowProject>(SHOW_PROJECT_EVENT, (project) => {
    setGitWindowProject(project);
    setProjectDir(project.projectDir);
  });

  return (
    <div className="h-screen flex flex-col overflow-hidden select-none bg-background text-on-surface">
      <header
        data-tauri-drag-region
        className="flex items-center justify-between h-auto pl-3 shrink-0 border-b border-white/5"
      >
        <div className="flex items-center gap-2 text-[rgba(232,234,240,0.4)]">
          <GitBranch size={12} />
          <span className="text-xs font-semibold tracking-wider">{baseName(projectDir)} git</span>
        </div>
        <WindowControls />
      </header>
      <div className="flex-1 min-h-0 overflow-auto">
        <GitView key={projectDir} cwd={projectDir} />
      </div>
    </div>
  );
}
