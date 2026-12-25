import type { GitStatusEntry } from "../../lib/ipc";
import { colorOfStatus, statusLetter } from "./fileStatus";

export function StatusBadge({ entry }: { entry: GitStatusEntry }) {
  const letter = statusLetter(entry);
  const color = colorOfStatus(letter);
  return (
    <span className="text-[9px] font-mono shrink-0 px-1 rounded" style={{ color, background: `${color}15` }}>
      {letter}
    </span>
  );
}
