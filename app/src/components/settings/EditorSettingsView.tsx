import { useSettings, SectionTitle, FieldRow } from "./SettingsShared";
import { ToggleSwitch } from "../ui/ToggleSwitch";
import { NumberInput } from "../ui/NumberInput";

export default function EditorSettingsView() {
  const { draft, updateDraft } = useSettings();

  return (
    <div className="space-y-5">
      <SectionTitle>Editor</SectionTitle>

      <div id="setting-editor-font-size">
        <FieldRow label="Editor Font Size" description="Font size for the file editor (CodeMirror).">
          <NumberInput
            value={draft.config.editor.font_size}
            min={8}
            max={48}
            onChange={(size) => updateDraft((d) => { d.config.editor.font_size = size; })}
          />
        </FieldRow>
      </div>

      <div id="setting-word-wrap">
        <FieldRow label="Word Wrap">
          <ToggleSwitch checked={draft.config.editor.word_wrap} onChange={(v) => updateDraft((d) => { d.config.editor.word_wrap = v; })} />
        </FieldRow>
      </div>

      <div id="setting-show-minimap">
        <FieldRow label="Show Minimap">
          <ToggleSwitch checked={draft.config.editor.show_minimap} onChange={(v) => updateDraft((d) => { d.config.editor.show_minimap = v; })} />
        </FieldRow>
      </div>

      <div id="setting-ai-live-suggestions">
        <FieldRow label="AI Live Suggestions" description="Show AI ghost-text suggestions while typing in the file view">
          <ToggleSwitch checked={draft.config.editor.ai_live_suggestions} onChange={(v) => updateDraft((d) => { d.config.editor.ai_live_suggestions = v; })} />
        </FieldRow>
      </div>

      <div id="setting-indent-markers">
        <FieldRow label="Indent Markers">
          <ToggleSwitch checked={draft.config.editor.indent_markers} onChange={(v) => updateDraft((d) => { d.config.editor.indent_markers = v; })} />
        </FieldRow>
      </div>

      <div id="setting-sticky-scroll">
        <FieldRow label="Sticky Scroll" description="Pin enclosing scope opening lines (functions, classes, blocks) to the top while scrolling">
          <ToggleSwitch checked={draft.config.editor.sticky_scroll} onChange={(v) => updateDraft((d) => { d.config.editor.sticky_scroll = v; })} />
        </FieldRow>
      </div>

      <div id="setting-lsp-enabled">
        <FieldRow label="Language Server (LSP)" description="Download and run language servers on demand for diagnostics, completions, and hover">
          <ToggleSwitch checked={draft.config.editor.lsp_enabled} onChange={(v) => updateDraft((d) => { d.config.editor.lsp_enabled = v; })} />
        </FieldRow>
      </div>
    </div>
  );
}
