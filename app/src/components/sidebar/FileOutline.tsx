import { type LucideIcon, Braces, Component, FunctionSquare, Package, Type } from "lucide-react";
import { useMemo } from "react";
import type { OpenFileOptions } from "../../lib/tabs";

interface SymbolKind {
  /** Finds the name of the symbol in a line. */
  pattern: RegExp;
  icon: LucideIcon;
  color: string;
}

/** The first one that matches a line counts. */
const SYMBOL_KINDS: SymbolKind[] = [
  { pattern: /^\s*(?:export\s+)?(?:abstract\s+)?class\s+(\w+)/, icon: Braces, color: "#42C6FF" },
  { pattern: /^\s*(?:export\s+)?interface\s+(\w+)/, icon: Type, color: "#FFB300" },
  { pattern: /^\s*(?:export\s+)?type\s+(\w+)/, icon: Type, color: "#FF7043" },
  {
    pattern: /^\s*(?:export\s+)?(?:async\s+)?function\s+(?:\*\s+)?(\w+)/,
    icon: FunctionSquare,
    color: "#9A7CFF",
  },
  {
    pattern: /^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*[:=]\s*(?:React\.)?(?:FC|FunctionComponent)/,
    icon: Component,
    color: "#4F8CFF",
  },
  {
    pattern: /^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\(|[\w_])/,
    icon: FunctionSquare,
    color: "#9A7CFF",
  },
  { pattern: /^\s*import\s+(?:\{\s*)?(\w+)/, icon: Package, color: "rgba(232,234,240,0.3)" },
];

function parseOutline(content: string) {
  return content.split("\n").flatMap((text, index) => {
    for (const { pattern, icon, color } of SYMBOL_KINDS) {
      const name = pattern.exec(text)?.[1];
      if (name) return [{ name, icon, color, line: index + 1 }];
    }
    return [];
  });
}

interface FileOutlineProps {
  filePath?: string;
  fileContent?: string;
  onOpenFile: (path: string, options?: OpenFileOptions) => void;
}

export function FileOutline({ filePath, fileContent, onOpenFile }: FileOutlineProps) {
  const symbols = useMemo(() => parseOutline(fileContent ?? ""), [fileContent]);

  if (!filePath) {
    return (
      <div className="px-3 py-2 text-sm text-[rgba(232,234,240,0.25)]">
        No file open
      </div>
    );
  }

  if (symbols.length === 0) {
    return (
      <div className="px-3 py-2 text-sm text-[rgba(232,234,240,0.25)]">
        No symbols found
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {symbols.map(({ name, icon: Icon, color, line }) => (
        <div
          key={line}
          onClick={() => onOpenFile(filePath, { lineNumber: line })}
          className="flex items-center gap-2 px-3 py-1 cursor-pointer transition-colors hover:bg-white/[0.03]"
          title={`Line ${line}`}
        >
          <Icon size={11} style={{ color }} />
          <span className="truncate text-[12px] text-[rgba(232,234,240,0.65)]">{name}</span>
          <span className="ml-auto text-xs font-mono shrink-0 text-[rgba(232,234,240,0.2)]">{line}</span>
        </div>
      ))}
    </div>
  );
}
