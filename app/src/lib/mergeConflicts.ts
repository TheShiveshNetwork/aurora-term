export function countConflicts(text: string): number {
  return text.match(/^<<<<<<</gm)?.length ?? 0;
}

/** Returns the file as it is on each side of the merge. */
export function splitConflicts(text: string): { ours: string; theirs: string } {
  const ours: string[] = [];
  const theirs: string[] = [];
  let part: "both" | "ours" | "base" | "theirs" = "both";

  for (const line of text.split("\n")) {
    if (part === "both" && line.startsWith("<<<<<<<")) part = "ours";
    else if (part === "ours" && line.startsWith("|||||||")) part = "base";
    else if ((part === "ours" || part === "base") && line.startsWith("=======")) part = "theirs";
    else if (part === "theirs" && line.startsWith(">>>>>>>")) part = "both";
    else {
      if (part === "both" || part === "ours") ours.push(line);
      if (part === "both" || part === "theirs") theirs.push(line);
    }
  }
  return { ours: ours.join("\n"), theirs: theirs.join("\n") };
}
