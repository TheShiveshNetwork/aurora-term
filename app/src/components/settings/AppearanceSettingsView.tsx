import { useSettings, SectionTitle, FieldRow, THEME_OPTIONS } from "./SettingsShared";
import { Button } from "../ui/Button";
import { SearchableSelect } from "../ui/SearchableSelect";

export default function AppearanceSettingsView() {
  const { draft, updateDraft } = useSettings();

  const theme = draft.config.terminal.theme;
  const editorTheme = draft.config.editor.theme;

  return (
    <div className="space-y-5">
      <SectionTitle>Appearance</SectionTitle>

      <div id="setting-theme">
        <FieldRow label="Theme">
          <div className="flex gap-2">
            <Button
              variant={theme === "dark" ? "primary" : "secondary"}
              size="sm"
              onClick={() => updateDraft((d) => { d.config.terminal.theme = "dark"; })}
            >
              Dark
            </Button>
            <Button
              variant={theme === "light" ? "primary" : "secondary"}
              size="sm"
              onClick={() => updateDraft((d) => { d.config.terminal.theme = "light"; })}
            >
              Light
            </Button>
          </div>
        </FieldRow>
      </div>

      <div id="setting-editor-theme">
        <FieldRow label="Editor Theme">
          <SearchableSelect
            value={editorTheme}
            options={THEME_OPTIONS}
            onChange={(val) => updateDraft((d) => { d.config.editor.theme = val; })}
            placeholder="Select theme"
            className="w-[200px]"
          />
        </FieldRow>
      </div>
    </div>
  );
}
