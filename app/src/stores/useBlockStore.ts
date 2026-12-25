import { create } from "zustand";
import type { Block } from "@aurora/types";

/** A dev server can print forever, so only the end of its output is kept. */
const MAX_OUTPUT_CHARS = 200_000;

/** Kept outside of the state, because it changes with each chunk and nothing shows it. */
const runningOutputs = new Map<string, string>();

interface BlockStore {
  // Both are keyed by the id of the session.
  blocks: Record<string, Block[]>;
  runningBlockId: Record<string, string | null>;
  /** Adds a command that starts now. */
  startBlock: (sessionId: string, block: Block) => void;
  appendBlockOutput: (blockId: string, chunk: string) => void;
  /** Ends the running command of a session, if there is one. */
  finishBlock: (sessionId: string, status: Exclude<Block["status"], "running">, exitCode?: number) => void;
  /** Forgets the commands that are done. */
  clearBlocks: (sessionId: string) => void;
  /** Drops what is kept for a session whose tab is closed. */
  forgetSession: (sessionId: string) => void;
}

export function blockOutput(blockId: string): string {
  return runningOutputs.get(blockId) ?? "";
}

export const useBlockStore = create<BlockStore>((set, get) => ({
  blocks: {},
  runningBlockId: {},

  startBlock: (sessionId, block) => {
    const replaced = get().runningBlockId[sessionId];
    if (replaced) runningOutputs.delete(replaced);
    set((state) => ({
      blocks: { ...state.blocks, [sessionId]: [...(state.blocks[sessionId] ?? []), block] },
      runningBlockId: { ...state.runningBlockId, [sessionId]: block.id },
    }));
  },

  appendBlockOutput: (blockId, chunk) => {
    runningOutputs.set(blockId, (blockOutput(blockId) + chunk).slice(-MAX_OUTPUT_CHARS));
  },

  finishBlock: (sessionId, status, exitCode) => {
    const blockId = get().runningBlockId[sessionId];
    if (!blockId) return;
    const result = { status, exit_code: exitCode, finished_at: Date.now(), output_summary: blockOutput(blockId) };
    runningOutputs.delete(blockId);
    set((state) => ({
      blocks: {
        ...state.blocks,
        [sessionId]: (state.blocks[sessionId] ?? []).map((block) =>
          block.id === blockId ? { ...block, ...result } : block,
        ),
      },
      runningBlockId: { ...state.runningBlockId, [sessionId]: null },
    }));
  },

  clearBlocks: (sessionId) =>
    set((state) => ({
      blocks: {
        ...state.blocks,
        [sessionId]: (state.blocks[sessionId] ?? []).filter((block) => block.status === "running"),
      },
    })),

  forgetSession: (sessionId) => {
    const running = get().runningBlockId[sessionId];
    if (running) runningOutputs.delete(running);
    set((state) => {
      const { [sessionId]: _blocks, ...blocks } = state.blocks;
      const { [sessionId]: _running, ...runningBlockId } = state.runningBlockId;
      return { blocks, runningBlockId };
    });
  },
}));
