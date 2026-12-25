import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn<(command: string, args: { message: string }) => Promise<void>>());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("./client", () => ({
  handleServerClosed: vi.fn(),
  registerLspHandler: vi.fn(),
  unregisterLspHandler: vi.fn(),
}));

import { tauriTransport } from "./transport";

const change = (version: number, text: string) =>
  JSON.stringify({
    jsonrpc: "2.0",
    method: "textDocument/didChange",
    params: { textDocument: { uri: "file:///a.ts", version }, contentChanges: [{ range: {}, text }] },
  });

const sentMessages = () => invoke.mock.calls.map(([, args]) => JSON.parse(args.message));

describe("tauriTransport", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    invoke.mockReset().mockResolvedValue(undefined);
  });

  it("joins quick edits without losing any", async () => {
    const transport = tauriTransport("typescript|root|main");
    transport.send(change(1, "a"));
    transport.send(change(2, "b"));
    await vi.advanceTimersByTimeAsync(300);

    const [message, ...others] = sentMessages();
    expect(others).toEqual([]);
    expect(message.params.textDocument.version).toBe(2);
    expect(message.params.contentChanges.map((c: { text: string }) => c.text)).toEqual(["a", "b"]);
  });

  it("sends pending edits before a request", async () => {
    const transport = tauriTransport("typescript|root|main");
    transport.send(change(1, "a"));
    transport.send(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "textDocument/hover" }));
    await vi.advanceTimersByTimeAsync(0);

    expect(sentMessages().map((message) => message.method)).toEqual([
      "textDocument/didChange",
      "textDocument/hover",
    ]);
  });
});
