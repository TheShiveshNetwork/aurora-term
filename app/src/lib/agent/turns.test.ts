import { expect, it } from "vitest";
import type { ChatMessage } from "../../stores/useAgentStore";
import { groupTurns } from "./turns";

const message = (id: string, role: ChatMessage["role"]): ChatMessage => ({ id, role, content: id, timestamp: 0 });

it("pairs questions with answers and keeps the ones without a partner", () => {
  const turns = groupTurns([
    message("a", "assistant"),
    message("b", "user"),
    message("c", "user"),
    message("d", "assistant"),
    message("e", "assistant"),
  ]);
  expect(turns.map(({ user, assistant }) => [user?.id, assistant?.id])).toEqual([
    [undefined, "a"],
    ["b", undefined],
    ["c", "d"],
    [undefined, "e"],
  ]);
});
