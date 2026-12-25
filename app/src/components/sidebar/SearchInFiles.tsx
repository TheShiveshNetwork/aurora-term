import type { FileSearchMatch, SearchResult } from "@aurora/types";
import { ChevronDown, ChevronRight, FileCode, Loader, MoreHorizontal, Search } from "lucide-react";
import { useState } from "react";
import { type FileSearch, useFileSearch } from "../../hooks/useFileSearch";
import { relativePath } from "../../lib/paths";
import { openFile } from "../../lib/tabs";
import { IconButton } from "../ui/IconButton";

/** Files with more matches start collapsed. */
const MAX_EXPANDED_MATCHES = 5;

const FIELD_CLASS =
  "w-full min-w-0 px-2 py-1 rounded text-xs text-[#E8EAF0] outline-none bg-white/[0.05] border border-white/[0.08]";

interface SearchInFilesProps {
  root: string;
  onClose: () => void;
}

export function SearchInFiles({ root, onClose }: SearchInFilesProps) {
  const [search, setSearch] = useState<FileSearch>({ query: "", include: "", exclude: "", caseSensitive: false });
  const [showsFilters, setShowsFilters] = useState(false);
  const { outcome, isSearching } = useFileSearch(root, search);
  const results = outcome?.results ?? [];
  const change = (changes: Partial<FileSearch>) => setSearch((current) => ({ ...current, ...changes }));

  return (
    <div
      className="flex flex-col h-full overflow-hidden select-none bg-[#0F131A]"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <div className="shrink-0 px-2 py-2 space-y-2">
        <div className="flex items-center gap-1">
          <div className="relative flex-1 min-w-0">
            <input
              autoFocus
              value={search.query}
              onChange={(event) => change({ query: event.target.value })}
              placeholder="Search in files..."
              className={`${FIELD_CLASS} pr-7`}
            />
            <button
              onClick={() => change({ caseSensitive: !search.caseSensitive })}
              title="Case sensitive"
              className={`absolute right-0 top-0 h-full w-6 text-xs rounded cursor-pointer transition-colors ${
                search.caseSensitive ? "text-[#4F8CFF] bg-[rgba(79,140,255,0.12)]" : "text-[rgba(232,234,240,0.35)]"
              }`}
            >
              Aa
            </button>
          </div>
          <IconButton title="Filter files" active={showsFilters} onClick={() => setShowsFilters(!showsFilters)}>
            <MoreHorizontal size={12} />
          </IconButton>
        </div>
        {showsFilters && (
          <>
            <label className="block text-xs">
              Files to include
              <input
                value={search.include}
                onChange={(event) => change({ include: event.target.value })}
                placeholder="e.g. *.ts, src/**"
                className={FIELD_CLASS}
              />
            </label>
            <label className="block text-xs">
              Files to exclude
              <input
                value={search.exclude}
                onChange={(event) => change({ exclude: event.target.value })}
                placeholder="e.g. node_modules/**"
                className={FIELD_CLASS}
              />
            </label>
          </>
        )}
      </div>

      <div className="flex-1 overflow-y-auto min-h-0 pb-1">
        {results.map((result) => (
          <FileMatches key={result.path} result={result} root={root} />
        ))}
        {results.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-8 px-4 text-center text-xs text-[rgba(232,234,240,0.25)]">
            {isSearching ? <Loader size={16} className="animate-spin" /> : <Search size={20} />}
            {isSearching ? "Searching..." : outcome ? (outcome.error ?? "No results found") : "Type to search across all files"}
          </div>
        )}
      </div>

      {results.length > 0 && <Summary results={results} />}
    </div>
  );
}

function plural(count: number, singular: string, many = `${singular}s`) {
  return `${count} ${count === 1 ? singular : many}`;
}

function Summary({ results }: { results: SearchResult[] }) {
  const matchCount = results.reduce((count, result) => count + result.matches.length, 0);
  return (
    <div className="shrink-0 px-3 py-1 text-xs text-center text-[rgba(232,234,240,0.25)] border-t border-white/[0.06]">
      {plural(matchCount, "result")} in {plural(results.length, "file")}
    </div>
  );
}

function FileMatches({ result: { path, matches }, root }: { result: SearchResult; root: string }) {
  const [isExpanded, setIsExpanded] = useState(matches.length <= MAX_EXPANDED_MATCHES);
  const Chevron = isExpanded ? ChevronDown : ChevronRight;
  return (
    <div>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        title={path}
        className="w-full flex items-center gap-1 px-3 py-1 text-left text-xs cursor-pointer text-[rgba(232,234,240,0.25)] hover:bg-white/5"
      >
        <Chevron size={10} className="shrink-0" />
        <FileCode size={11} className="shrink-0" />
        <span className="font-medium truncate text-[rgba(232,234,240,0.7)]">{relativePath(path, root)}</span>
        <span className="ml-auto shrink-0">{plural(matches.length, "match", "matches")}</span>
      </button>
      {isExpanded && matches.map((match, index) => <MatchLine key={index} path={path} match={match} />)}
    </div>
  );
}

function MatchLine({ path, match }: { path: string; match: FileSearchMatch }) {
  const { line, line_number: lineNumber, match_start: matchStart, match_end: matchEnd } = match;
  return (
    <button
      onClick={() => openFile(path, { lineNumber, matchStart, matchEnd })}
      className="w-full flex items-center gap-2 pl-8 pr-3 py-0.5 text-left text-xs font-mono cursor-pointer text-[rgba(232,234,240,0.5)] hover:bg-white/5"
    >
      <span className="shrink-0 text-[rgba(232,234,240,0.2)]">{lineNumber}</span>
      <span className="truncate leading-tight">
        {line.slice(0, matchStart)}
        <mark className="text-[#4F8CFF] bg-[rgba(79,140,255,0.12)]">{line.slice(matchStart, matchEnd)}</mark>
        {line.slice(matchEnd)}
      </span>
    </button>
  );
}
