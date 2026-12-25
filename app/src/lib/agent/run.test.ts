import { beforeEach, describe, expect, it, vi } from "vitest";

const { writes, requests, files, answers } = vi.hoisted(() => {
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { navigator: { userAgent: "Windows" } }),
  });
  return {
    writes: [] as string[],
    requests: [] as string[],
    files: new Map<string, string>(),
    answers: [] as object[],
  };
});

vi.mock("../osNotify", () => ({ notifyNative: async () => {} }));
vi.mock("../ipc", () => ({
  pty: { spawn: async () => {}, write: async (_id: string, data: string) => void writes.push(data) },
  config: { get: async () => ({ ai: { require_review_for_commands: true, require_review_for_writes: true } }) },
  system: {
    agentPlanStep: async () => (requests.push("plan"), answers.shift()),
    agentApproveTool: async () => (requests.push("approve"), answers.shift()),
    agentStopRun: async () => {},
    agentClearThread: async () => {},
    agentGetThinking: async () => ({ status: "none" }),
    pathExists: async (path: string) => files.has(path),
    readFileContent: async (path: string) => files.get(path),
  },
}));

import { useAgentStore } from "../../stores/useAgentStore";
import { useBlockStore } from "../../stores/useBlockStore";
import { useSessionStore } from "../../stores/useSessionStore";
import { markShellReady, runCommand } from "../terminal/commands";
import { approvePending, startTask, stopRun } from "./run";

const ID = "tab";
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const toolCall = (tool_name: string, args: object) => ({
  status: "requires_approval",
  run_id: "run",
  tool_call_id: "call",
  tool_name,
  args,
});

async function startUntilApproval(call: object) {
  answers.push(call, { status: "completed", message: "Done" });
  startTask(ID, "Do it", "terminal");
  await settle();
  expect(useAgentStore.getState().sessions[ID]?.status).toBe("paused");
}

beforeEach(() => {
  writes.length = 0;
  requests.length = 0;
  answers.length = 0;
  files.clear();
  useAgentStore.setState({ sessions: {} });
  useBlockStore.setState({ blocks: {}, runningBlockId: {} });
  useSessionStore.setState({ tabs: [] });
  useSessionStore.getState().addTab({ id: ID, name: "Terminal", type: "terminal", created_at: 1 });
  markShellReady(ID);
});

describe("stopRun", () => {
  it("leaves the command of the user running, and never starts the one of the agent", async () => {
    await runCommand(ID, "npm run dev");
    await startUntilApproval(toolCall("shell_terminal", { command: "rm important" }));
    void approvePending(ID);
    await settle();
    stopRun(ID);
    useBlockStore.getState().finishBlock(ID, "success");
    await settle();
    expect(writes).toEqual(["npm run dev\r"]);
    expect(requests).toEqual(["plan"]);
  });

  it("interrupts the command of the agent, and does not report it", async () => {
    await startUntilApproval(toolCall("shell_terminal", { command: "sleep 9" }));
    void approvePending(ID);
    await settle();
    stopRun(ID);
    await settle();
    expect(writes).toEqual(["sleep 9\r", "\u0003"]);
    expect(requests).toEqual(["plan"]);
  });

  it.each([
    ["ends a leftover command in a hidden shell", false, ["sleep 9\r", "\u0003"]],
    ["leaves a leftover command in a terminal running", true, ["sleep 9\r"]],
  ])("%s", async (_name, isTerminal, expected) => {
    if (!isTerminal) useSessionStore.setState({ tabs: [] });
    await startUntilApproval(toolCall("shell_terminal", { command: "sleep 9" }));
    void approvePending(ID);
    await settle();
    answers.length = 0;
    await startUntilApproval(toolCall("shell_terminal", { command: "next" }));
    stopRun(ID);
    expect(writes).toEqual(expected);
  });
});

describe("a write", () => {
  const refreshes: string[] = [];
  window.addEventListener("aurora-refresh-file", () => refreshes.push("refresh"));

  it("does not reload the open file when nothing was written", async () => {
    files.set("/a.txt", "before");
    await startUntilApproval(toolCall("write_file", { path: "/a.txt", content: "after" }));
    await approvePending(ID);
    expect(requests).toEqual(["plan", "approve"]);
    expect(refreshes).toEqual([]);
  });
});
