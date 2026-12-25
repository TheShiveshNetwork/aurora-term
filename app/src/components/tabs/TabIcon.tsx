import type { Tab } from "@aurora/types";
import { FileText, GitBranch, GitBranchPlus, GitMerge, type LucideIcon, Terminal } from "lucide-react";

const ICONS: Record<Tab["type"], { Icon: LucideIcon; color: string }> = {
  terminal: { Icon: Terminal, color: "text-[rgba(154,124,255,0.7)]" },
  file: { Icon: FileText, color: "text-[rgba(79,140,255,0.7)]" },
  diff: { Icon: GitBranchPlus, color: "text-[rgba(79,140,255,0.7)]" },
  merge: { Icon: GitMerge, color: "text-[rgba(255,179,0,0.7)]" },
  git: { Icon: GitBranch, color: "text-[rgba(79,140,255,0.7)]" },
};

export function TabIcon({ type, size, colored = false }: { type: Tab["type"]; size: number; colored?: boolean }) {
  const { Icon, color } = ICONS[type];
  return <Icon size={size} className={`shrink-0 ${colored ? color : ""}`} />;
}
