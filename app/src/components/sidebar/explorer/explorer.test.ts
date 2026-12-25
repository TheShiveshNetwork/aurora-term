import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileNode } from "../../../lib/ipc";
import { deleteNodes, visibleNodes } from "./fileNodes";
import { treeRows } from "./treeRows";

const deletePath = vi.hoisted(() => vi.fn((_path: string) => Promise.resolve()));
vi.mock("../../../lib/ipc", () => ({ system: { deletePath } }));

const file = (path: string): FileNode => ({ path, name: path.split("/").pop() ?? "", is_dir: false });
const folder = (path: string): FileNode => ({ ...file(path), is_dir: true });

describe("visibleNodes", () => {
  it("sorts folders and dotfiles first and hides editor and git internals", () => {
    const names = visibleNodes([
      file("b.ts"), file("a.ts"), file(".env"), folder("src"), folder(".git"), folder(".github"), file("a.swp"),
    ]).map((node) => node.name);
    expect(names).toEqual([".github", "src", ".env", "a.ts", "b.ts"]);
  });
});

describe("deleteNodes", () => {
  beforeEach(() => deletePath.mockClear());

  it("does not delete the content of a deleted folder again", async () => {
    await deleteNodes([file("/p/src/a.ts"), folder("/p/src"), file("/p/src.ts")]);
    expect(deletePath.mock.calls).toEqual([["/p/src"], ["/p/src.ts"]]);
  });
});

describe("treeRows", () => {
  it("lists open folders with their content below them", () => {
    const listings = new Map([
      ["/p", [folder("/p/src"), folder("/p/tests"), file("/p/a.ts")]],
      ["/p/src", []],
    ]);
    const rows = treeRows("/p", { listings, expanded: new Set(["/p/src", "/p/tests"]), newEntryFolder: "/p" });
    expect(rows.map((row) => (row.kind === "message" ? row.text : row.kind === "node" ? row.node.path : row.kind))).toEqual([
      "/p/src", "Empty", "/p/tests", "Loading…", "/p/a.ts", "new-entry",
    ]);
  });
});
