import type { ModelInfo } from "@aurora/types";
import { describe, expect, it } from "vitest";
import { repairModels } from "./modelDefaults";

function model(id: string, supports_tools = true): ModelInfo {
  return { id, display_name: id, supports_tools, max_tokens: null, context_window: null };
}

const NONE = { fast_model: "", balanced_model: "", powerful_model: "", selected_model: null };
const OFFERED = [model("base"), model("quick-mini"), model("huge-pro"), model("speech", false)];

describe("repairModels", () => {
  it("fills in the models of a new installation", () => {
    expect(repairModels(NONE, OFFERED)).toEqual({
      fast_model: "quick-mini",
      balanced_model: "quick-mini",
      powerful_model: "huge-pro",
      selected_model: null,
    });
  });

  it("replaces only the selected model when there is one", () => {
    const current = { ...NONE, fast_model: "gone", selected_model: "gone" };
    expect(repairModels(current, OFFERED)).toEqual({ ...current, selected_model: "quick-mini" });
  });

  it("keeps models that are still offered", () => {
    expect(repairModels({ ...NONE, selected_model: "base" }, OFFERED)).toBeNull();
    const tiers = { ...NONE, fast_model: "base", balanced_model: "base", powerful_model: "base" };
    expect(repairModels(tiers, OFFERED)).toBeNull();
  });

  it("changes nothing when no model is offered", () => {
    expect(repairModels(NONE, [])).toBeNull();
  });
});
