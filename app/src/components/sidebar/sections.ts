import type { SideSection } from "../../stores/useAppShellStore";

export const SECTIONS: { id: SideSection; label: string }[] = [
  { id: "folders", label: "Folders" },
  { id: "open-tabs", label: "Open Tabs" },
  { id: "outline", label: "Outline" },
  { id: "timeline", label: "Timeline" },
  { id: "git", label: "Git" },
];

/** These describe the open file, and a terminal has none. */
export const FILE_SECTIONS: SideSection[] = ["outline", "timeline"];
