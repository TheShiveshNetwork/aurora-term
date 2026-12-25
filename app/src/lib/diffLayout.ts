interface DiffLayoutLine {
  text: string;
  /** The line in the file, for lines that are in the file. */
  fileLine?: number;
  /** Set for a line that stands for unchanged lines: the index of the first one. */
  collapsed?: number;
}

/** Fewer unchanged lines than this do not get smaller by hiding them. */
const MIN_COLLAPSED_LINES = 4;

/**
 * Prepares a unified diff to be shown. With `expanded`, long unchanged parts are
 * replaced by one line, except for the ones whose first index is in the set.
 */
export function layoutDiff(diff: string, expanded?: Set<number>): DiffLayoutLine[] {
  const result: DiffLayoutLine[] = [];
  let unchanged: DiffLayoutLine[] = [];
  let unchangedStart = 0;
  let oldLine = 0;
  let newLine = 0;

  const flushUnchanged = () => {
    if (expanded && !expanded.has(unchangedStart) && unchanged.length >= MIN_COLLAPSED_LINES) {
      result.push({ text: `… ${unchanged.length} unchanged lines …`, collapsed: unchangedStart });
    } else {
      result.push(...unchanged);
    }
    unchanged = [];
  };

  const lines = diff.replace(/\r?\n$/, "").split(/\r?\n/);
  lines.forEach((text, index) => {
    if (text.startsWith(" ")) {
      if (unchanged.length === 0) unchangedStart = index;
      unchanged.push({ text, fileLine: newLine });
      oldLine++;
      newLine++;
      return;
    }
    flushUnchanged();

    const hunk = /^@@ -(\d+)\S* \+(\d+)/.exec(text);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      result.push({ text });
    } else if (text.startsWith("+") && newLine > 0) {
      result.push({ text, fileLine: newLine++ });
    } else if (text.startsWith("-") && oldLine > 0) {
      result.push({ text, fileLine: oldLine++ });
    } else {
      result.push({ text });
    }
  });
  flushUnchanged();
  return result;
}
