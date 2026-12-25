import { describe, expect, it } from "vitest";
import type { AppConfig } from "./ipc";
import { hasUnsavedChanges } from "./settingsDraft";

function draft() {
  const config = {
    ai: { active_provider: "openai", require_review_for_writes: true },
    cloud: { auto_sync: false, synced: true },
    editor: { font_size: 13 },
  };
  return {
    // Only the parts that the tests change.
    config: config as unknown as AppConfig,
    sidebarCollapsed: false,
    showAiBar: false,
    chatInputOpen: false,
    fileChatInputOpen: false,
    tabBarVisible: true,
  };
}

describe("hasUnsavedChanges", () => {
  it("is false for an untouched page", () => {
    expect(hasUnsavedChanges(draft(), draft())).toBe(false);
  });

  it("is false when only the provider changed", () => {
    const initial = draft();
    const next = draft();
    next.config.ai.active_provider = "groq";
    expect(hasUnsavedChanges(next, initial)).toBe(false);
  });

  it("is false when only cloud sync state changed", () => {
    const initial = draft();
    const next = draft();
    next.config.cloud.synced = false;
    expect(hasUnsavedChanges(next, initial)).toBe(false);
  });

  it("is true when the provider and another setting both changed", () => {
    const initial = draft();
    const next = draft();
    next.config.ai.active_provider = "groq";
    next.config.editor.font_size = 15;
    expect(hasUnsavedChanges(next, initial)).toBe(true);
  });

  it("is true for a sidebar toggle alone", () => {
    const initial = draft();
    const next = draft();
    next.sidebarCollapsed = true;
    expect(hasUnsavedChanges(next, initial)).toBe(true);
  });

  it("is true for another setting of the agent", () => {
    const next = draft();
    next.config.ai.require_review_for_writes = false;
    expect(hasUnsavedChanges(next, draft())).toBe(true);
  });
});
