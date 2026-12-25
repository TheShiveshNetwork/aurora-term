import {
  FileArchive, FileAudio, FileCode, FileImage, FileJson, FileSpreadsheet, FileText, FileVideo,
} from "lucide-react";

const FILE_ICON_MAP: Partial<Record<string, { icon: typeof FileText; color: string }>> = {
  ts: { icon: FileCode, color: "#3178C6" }, tsx: { icon: FileCode, color: "#3178C6" },
  js: { icon: FileCode, color: "#F7DF1E" }, jsx: { icon: FileCode, color: "#F7DF1E" },
  rs: { icon: FileCode, color: "#DEA584" }, py: { icon: FileCode, color: "#3572A5" },
  go: { icon: FileCode, color: "#00ADD8" }, json: { icon: FileJson, color: "#8BC34A" },
  css: { icon: FileCode, color: "#42A5F5" }, scss: { icon: FileCode, color: "#C6538C" },
  html: { icon: FileCode, color: "#E44D26" }, svg: { icon: FileImage, color: "#FFB300" },
  png: { icon: FileImage, color: "#29B6F6" }, jpg: { icon: FileImage, color: "#29B6F6" },
  jpeg: { icon: FileImage, color: "#29B6F6" }, gif: { icon: FileImage, color: "#29B6F6" },
  ico: { icon: FileImage, color: "#29B6F6" }, md: { icon: FileText, color: "#42A5F5" },
  toml: { icon: FileCode, color: "#9C27B0" }, yaml: { icon: FileCode, color: "#6B2FA0" },
  yml: { icon: FileCode, color: "#6B2FA0" }, lock: { icon: FileArchive, color: "#78909C" },
  csv: { icon: FileSpreadsheet, color: "#43A047" }, mp3: { icon: FileAudio, color: "#FF7043" },
  wav: { icon: FileAudio, color: "#FF7043" }, mp4: { icon: FileVideo, color: "#FF7043" },
  zip: { icon: FileArchive, color: "#78909C" }, gz: { icon: FileArchive, color: "#78909C" },
  sql: { icon: FileCode, color: "#E91E63" }, sh: { icon: FileCode, color: "#4CAF50" },
  ps1: { icon: FileCode, color: "#012456" },
};

interface FileIconProps {
  name: string;
  isActive: boolean;
  isIgnored: boolean;
}

export function FileIcon({ name, isActive, isIgnored }: FileIconProps) {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  const { icon: Icon, color } = FILE_ICON_MAP[extension] ?? { icon: FileText, color: "rgba(232,234,240,0.4)" };
  return (
    <Icon size={12} className="shrink-0" style={{ color: isActive ? "#4F8CFF" : color, opacity: isIgnored ? 0.4 : 1 }} />
  );
}
