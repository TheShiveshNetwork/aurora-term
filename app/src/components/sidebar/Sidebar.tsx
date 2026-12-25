import { useEffect, useRef, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { useSessionStore } from "../../stores/useSessionStore";
import { useAppShellStore, type SideSection } from "../../stores/useAppShellStore";
import { useDragResize } from "../../hooks/useDragResize";
import { system } from "../../lib/ipc";
import { openFile } from "../../lib/tabs";
import { GitTree, type GitTreeHandle } from "../git/GitTree";
import { NewTabButton } from "../tabs/NewTabButton";
import { ResizeHandle } from "../ui/ResizeHandle";
import { CollapsibleSection } from "./CollapsibleSection";
import { ExplorerSection, type FileClipboard } from "./explorer/ExplorerSection";
import { FileOutline } from "./FileOutline";
import { FileTimeline } from "./FileTimeline";
import { OpenTabs } from "./OpenTabs";
import { SearchInFiles } from "./SearchInFiles";
import { SectionMenu } from "./SectionMenu";
import { IconButton } from "../ui/IconButton";
import { FILE_SECTIONS, SECTIONS } from "./sections";
import { useSectionLayout } from "./useSectionLayout";

interface SidebarProps {
  collapsed: boolean;
  root: string;
  gitRoot: string | null;
  activeFilePath?: string;
}

export function Sidebar({ collapsed, root, gitRoot, activeFilePath }: SidebarProps) {
  const { size: width, onMouseDown: startResize } = useDragResize({ edge: "right", min: 160, max: 520, initial: 220 });
  const [timelineKey, setTimelineKey] = useState(0);
  const gitTreeRef = useRef<GitTreeHandle>(null);

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  // Here, because the explorer goes away while the search is open.
  const [clipboard, setClipboard] = useState<FileClipboard | null>(null);
  const sectionVisibility = useAppShellStore((state) => state.sectionVisibility);
  const isTerminalActive = useSessionStore(
    (state) => state.tabs.find((tab) => tab.id === state.activeTabId)?.type === "terminal",
  );
  const activeFileContent = useSessionStore(
    (state) => state.tabs.find((tab) => tab.type === "file" && tab.filePath === activeFilePath)?.fileContent,
  );

  const unavailable = isTerminalActive ? FILE_SECTIONS : [];
  const isVisible = (section: SideSection) => sectionVisibility[section] && !unavailable.includes(section);
  const { containerRef, layoutOf } = useSectionLayout(SECTIONS.map(({ id }) => id).filter(isVisible));

  useEffect(() => {
    if (root) system.watchDirectory(root).catch(console.error);
  }, [root]);

  if (collapsed) return null;

  return (
    <aside
      className="relative flex flex-col z-20 h-full shrink-0 overflow-hidden bg-[#0F131A] border-r border-white/[0.06]"
      style={{ width }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex items-center justify-between px-3 h-[34px] shrink-0 select-none">
        <span className="text-[11px] font-bold tracking-[0.08em] uppercase text-white/35">Explorer</span>
        <div className="flex items-center gap-0.5">
          <IconButton title="Search in Files" onClick={() => setIsSearchOpen(!isSearchOpen)} active={isSearchOpen}>
            <Search size={12} />
          </IconButton>
          <SectionMenu unavailable={unavailable} />
        </div>
      </div>

      <div ref={containerRef} className="flex flex-col flex-1 min-h-0 overflow-hidden">
        {isSearchOpen ? (
          <SearchInFiles root={root} onClose={() => setIsSearchOpen(false)} />
        ) : (
          <>
            {isVisible("folders") && root && (
              <ExplorerSection
                key={root}
                root={root}
                activeFilePath={activeFilePath}
                layout={layoutOf("folders")}
                clipboard={clipboard}
                onClipboardChange={setClipboard}
                onOpenFile={openFile}
              />
            )}
            {isVisible("open-tabs") && (
              <CollapsibleSection
                label="Open Tabs"
                layout={layoutOf("open-tabs")}
                controls={<NewTabButton size="small" />}
              >
                <OpenTabs />
              </CollapsibleSection>
            )}
            {isVisible("outline") && (
              <CollapsibleSection label="Outline" layout={layoutOf("outline")}>
                <FileOutline filePath={activeFilePath} fileContent={activeFileContent} onOpenFile={openFile} />
              </CollapsibleSection>
            )}
            {isVisible("timeline") && (
              <CollapsibleSection
                label="Timeline"
                layout={layoutOf("timeline")}
                controls={
                  <IconButton title="Refresh" onClick={() => setTimelineKey((key) => key + 1)}>
                    <RefreshCw size={12} />
                  </IconButton>
                }
              >
                <FileTimeline key={`${timelineKey}:${activeFilePath}`} cwd={root} filePath={activeFilePath} />
              </CollapsibleSection>
            )}
            {isVisible("git") && (
              <CollapsibleSection
                label="Git Graph"
                layout={layoutOf("git")}
                controls={
                  <IconButton title="Refresh" onClick={() => gitTreeRef.current?.reload()}>
                    <RefreshCw size={12} />
                  </IconButton>
                }
              >
                <GitTree key={gitRoot ?? root} ref={gitTreeRef} cwd={gitRoot ?? root} />
              </CollapsibleSection>
            )}
          </>
        )}
      </div>

      <ResizeHandle edge="right" onMouseDown={startResize} />
    </aside>
  );
}
