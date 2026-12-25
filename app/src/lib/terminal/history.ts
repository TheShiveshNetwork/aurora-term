import type { Block } from "@aurora/types";

/**
 * The commands of a terminal and of the shells before it, without repetitions.
 * The result starts with the oldest one, and `shellHistory` with the newest.
 */
export function mergeHistory(blocks: Block[], shellHistory: string[]): string[] {
  const newestFirst = [...blocks.map((block) => block.command).reverse(), ...shellHistory];
  const commands = new Map<string, string>();
  for (const entry of newestFirst) {
    // Lines of a longer command end with the character that continues them.
    const command = entry.replace(/[`\\]+$/, "").trim();
    const key = command.toLowerCase();
    if (command && !commands.has(key)) commands.set(key, command);
  }
  return [...commands.values()].reverse();
}
