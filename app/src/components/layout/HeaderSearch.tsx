import { FileText, FolderOpen, Loader2, type LucideIcon, Search, Settings, Sliders, Terminal } from "lucide-react";
import { Fragment, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { type FileNode, system } from "../../lib/ipc";
import { getEffectiveKeybinding } from "../../lib/keybindings";
import { notifyError } from "../../lib/notify";
import { relativePath } from "../../lib/paths";
import { openSettingsWindow } from "../../lib/settings";
import { openFile, openTerminal } from "../../lib/tabs";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { categoryFor, SETTINGS_MANIFEST } from "../settings/settingsManifest";

const SEARCH_DELAY_MS = 200;
const MAX_FOLDERS = 6;
const MAX_FILES = 8;
const MAX_SETTINGS = 6;
/** With less room the bar becomes a button. */
const MIN_WIDTH = 140;

interface ResultItem {
  key: string;
  label: string;
  description?: string;
  detail: string;
  open: () => void;
}

interface ResultGroup {
  title: string;
  TitleIcon: LucideIcon;
  ItemIcon: LucideIcon;
  items: ResultItem[];
}

function useFileSearch(query: string, root: string) {
  const [found, setFound] = useState<{ query: string; nodes: FileNode[] }>({ query: "", nodes: [] });

  useEffect(() => {
    if (!query || !root) return;
    let cancelled = false;
    const show = (nodes: FileNode[]) => {
      if (!cancelled) setFound({ query, nodes });
    };
    const timer = setTimeout(() => {
      system
        .searchFiles(root, query)
        .then(show)
        .catch((error) => {
          console.warn("Failed to search for files:", error);
          show([]);
        });
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, root]);

  return { nodes: query ? found.nodes : [], isSearching: query !== "" && root !== "" && found.query !== query };
}

function findResults(query: string, nodes: FileNode[], root: string): ResultGroup[] {
  if (!query) return [];
  const text = query.toLowerCase();
  // The last results are shown until the next ones are there.
  const matching = nodes.filter((node) => relativePath(node.path, root).toLowerCase().includes(text));
  const toItem = (node: FileNode, open: () => void): ResultItem => ({
    key: node.path,
    label: node.is_dir ? `${node.name}/` : node.name,
    detail: relativePath(node.path, root),
    open,
  });

  const groups: ResultGroup[] = [
    {
      title: "Open terminal in",
      TitleIcon: Terminal,
      ItemIcon: FolderOpen,
      items: matching
        .filter((node) => node.is_dir)
        .slice(0, MAX_FOLDERS)
        .map((node) => toItem(node, () => void openTerminal(node.path))),
    },
    {
      title: "Files",
      TitleIcon: FileText,
      ItemIcon: FileText,
      items: matching
        .filter((node) => !node.is_dir)
        .slice(0, MAX_FILES)
        .map((node) => toItem(node, () => openFile(node.path))),
    },
    {
      title: "Settings",
      TitleIcon: Sliders,
      ItemIcon: Settings,
      items: SETTINGS_MANIFEST.map((setting) => ({ setting, category: categoryFor(setting.section, setting.subPage) }))
        .filter(({ setting, category }) =>
          [setting.label, setting.description, category].some((part) => part.toLowerCase().includes(text)),
        )
        .slice(0, MAX_SETTINGS)
        .map(({ setting, category }) => ({
          key: setting.id,
          label: setting.label,
          description: setting.description,
          detail: category,
          open: () =>
            void openSettingsWindow({
              section: setting.section,
              sub: setting.subPage,
              element: setting.elementId,
            }).catch(notifyError),
        })),
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}

/** Finds folders, files and settings from the header. */
export function HeaderSearch({ root }: { root: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [value, setValue] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const overrides = useSettingsStore((state) => state.keybindingOverrides);
  const query = value.trim();
  const { nodes, isSearching } = useFileSearch(query, root);
  const groups = useMemo(() => findResults(query, nodes, root), [query, nodes, root]);
  const items = groups.flatMap((group) => group.items);
  const selectedIndex = items.findIndex((item) => item.key === selectedKey);
  // Without room for the bar, it opens above the app.
  const isOverlay = isCollapsed && isFocused;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => setIsCollapsed(container.offsetWidth < MIN_WIDTH));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const focus = () => {
      setIsFocused(true);
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener("focus-search-bar", focus);
    return () => window.removeEventListener("focus-search-bar", focus);
  }, []);

  const close = () => {
    setIsFocused(false);
    setValue("");
    setSelectedKey(null);
    inputRef.current?.blur();
  };

  const openItem = (item: ResultItem) => {
    close();
    item.open();
  };

  const select = (step: number) => {
    const start = selectedIndex === -1 && step < 0 ? 0 : selectedIndex;
    setSelectedKey(items[(start + step + items.length) % items.length]?.key ?? null);
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown") select(1);
    else if (event.key === "ArrowUp") select(-1);
    else if (event.key === "Enter") {
      const selected = items[selectedIndex];
      if (selected) openItem(selected);
    } else if (event.key === "Escape") close();
    else return;
    event.preventDefault();
  };

  const bar = (
    <div
      className={`flex items-center h-9 py-1 px-2 gap-3 rounded-sm w-full border warp-input-glow transition-all duration-200 ${
        isOverlay ? "bg-surface/95 backdrop-blur-xl" : "bg-white/3"
      } ${isFocused ? "border-primary/30" : "border-outline"}`}
    >
      <Search size={14} className={`shrink-0 ${isFocused ? "text-primary/70" : "text-[rgba(232,234,240,0.3)]"}`} />
      <input
        ref={inputRef}
        autoFocus={isOverlay}
        type="text"
        placeholder="Search files and settings…"
        className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-white/25 min-w-0 text-[#E8EAF0]"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setSelectedKey(null);
        }}
        onFocus={() => setIsFocused(true)}
        onBlur={close}
        onKeyDown={handleKeyDown}
      />
      {isSearching && <Loader2 size={14} className="animate-spin shrink-0 text-primary/60" />}
      {!isFocused && (
        <kbd className="shrink-0 text-sm flex items-center gap-1 font-mono px-1.5 py-0.5 rounded-[6px] select-none bg-white/[0.06] border border-white/[0.08] text-[rgba(232,234,240,0.35)]">
          {getEffectiveKeybinding("command-palette", overrides)
            .split("+")
            .map((part) => (
              <span key={part}>{part}</span>
            ))}
        </kbd>
      )}
    </div>
  );

  const results = isFocused && items.length > 0 && (
    <div
      // Keeps the focus in the input, which would otherwise close the results.
      onMouseDown={(event) => event.preventDefault()}
      className={`mt-1 max-h-[320px] overflow-y-auto scrollbar-thin rounded-sm bg-surface/90 backdrop-blur-xl border border-outline-variant/10 shadow-xl z-[999] ${
        isOverlay ? "" : "absolute top-full left-0 right-0"
      }`}
    >
      {groups.map(({ title, TitleIcon, ItemIcon, items: groupItems }, index) => (
        <Fragment key={title}>
          {index > 0 && <div className="h-px mx-3 bg-white/6" />}
          <div className="flex items-center gap-2 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface/40 bg-white/3">
            <TitleIcon size={11} />
            {title}
          </div>
          {groupItems.map((item) => {
            const isSelected = item.key === selectedKey;
            return (
              <button
                key={item.key}
                ref={(element) => {
                  if (isSelected) element?.scrollIntoView({ block: "nearest" });
                }}
                onClick={() => openItem(item)}
                onMouseMove={() => setSelectedKey(item.key)}
                className={`flex items-center gap-2.5 w-full text-left px-3 py-2 text-[12px] transition-colors cursor-pointer text-on-surface ${
                  isSelected ? "bg-primary-container" : "hover:bg-white/5"
                }`}
              >
                <ItemIcon size={13} className="shrink-0 text-primary/60" />
                <span className="flex flex-col min-w-0 flex-1">
                  <span className="truncate">{item.label}</span>
                  {item.description && (
                    <span className="text-[11px] truncate text-on-surface/35">{item.description}</span>
                  )}
                </span>
                <span className="ml-auto shrink-0 max-w-[45%] truncate text-[10px] font-mono text-on-surface/35">
                  {item.detail}
                </span>
              </button>
            );
          })}
        </Fragment>
      ))}
    </div>
  );

  return (
    <div ref={containerRef} data-tauri-no-drag className="relative flex justify-center min-w-0 w-full max-w-[400px]">
      {isOverlay ? (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/30">
          <div className="w-full max-w-md px-4">
            {bar}
            {results}
          </div>
        </div>
      ) : isCollapsed ? (
        <button
          onClick={() => setIsFocused(true)}
          className="p-2 rounded-[10px] transition-colors cursor-pointer text-[rgba(232,234,240,0.45)] hover:bg-white/5 hover:text-[#E8EAF0]"
          title="Search"
        >
          <Search size={14} />
        </button>
      ) : (
        <>
          {bar}
          {results}
        </>
      )}
    </div>
  );
}
