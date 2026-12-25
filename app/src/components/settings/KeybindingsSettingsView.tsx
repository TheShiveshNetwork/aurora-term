import React, { useEffect, useRef, useState } from "react";
import { useSettings, SectionTitle } from "./SettingsShared";
import { Pencil, RotateCw, Search, X } from "lucide-react";
import {
  DEFAULT_KEYBINDINGS,
  formatKeybinding,
  getEffectiveKeybinding,
  type KeybindingDef,
  pressedKeybinding,
} from "../../lib/keybindings";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

// Shared by the header and the rows, so that their columns align.
const tableGrid =
  "grid grid-cols-[24px_minmax(0,4fr)_minmax(96px,1.8fr)_minmax(52px,1fr)] sm:grid-cols-[24px_minmax(0,4fr)_minmax(96px,1.8fr)_minmax(64px,1.2fr)_minmax(52px,1fr)]";

export default function KeybindingsSettingsView() {
  const { draft, updateDraft } = useSettings();
  const keybindingOverrides = draft.config.keybindings.overrides;

  const setKeybindingOverride = (id: string, keys: string) => {
    updateDraft((d) => {
      d.config.keybindings.overrides[id] = keys;
    });
  };

  const resetKeybindingOverride = (id: string) => {
    updateDraft((d) => {
      delete d.config.keybindings.overrides[id];
    });
  };

  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  /** Pressing a shortcut searches for it. */
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const pressed = pressedKeybinding(e);
    if (!pressed?.includes("+") || ["Escape", "Enter", "Tab"].includes(e.key)) return;
    // Capital letters and AltGr characters are normal text.
    if (e.key.length === 1 && (!(e.ctrlKey || e.metaKey || e.altKey) || e.getModifierState("AltGraph"))) return;
    // Editing the search text itself.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && "acvxyz".includes(e.key.toLowerCase())) return;
    if (["ArrowLeft", "ArrowRight", "Home", "End", "Backspace", "Delete"].includes(e.key)) return;
    e.preventDefault();
    setSearch(pressed);
  };

  const getKeys = (kb: KeybindingDef) => getEffectiveKeybinding(kb.id, keybindingOverrides);

  const query = search.toLowerCase();
  const filtered = DEFAULT_KEYBINDINGS.filter((kb) =>
    [kb.command, getKeys(kb), kb.when].some((text) => text.toLowerCase().includes(query)),
  );

  const editingKb = DEFAULT_KEYBINDINGS.find((kb) => kb.id === editingId);

  return (
    <div className="space-y-4" id="setting-keybindings">
      <SectionTitle>Keybindings</SectionTitle>

      <div className="relative">
        <Search
          size={13}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-on-surface/30"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          placeholder="Search keybindings by command, shortcut, or context..."
          className="w-full text-[13px] pl-8 pr-8 py-2 rounded-lg outline-none transition-colors bg-white/3 border border-white/7 text-on-surface"
        />
        {search && (
          <button
            onClick={() => setSearch("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-white/10 transition-colors text-on-surface/35 cursor-pointer"
          >
            <X size={13} />
          </button>
        )}
      </div>

      <div className="rounded-lg border border-white/6 overflow-hidden">
        <div className="overflow-x-auto w-full" style={{ scrollbarWidth: "thin" }}>
          <div className={`items-center overflow-hidden text-[11px] font-semibold uppercase tracking-wider px-3 py-2 select-none bg-white/3 text-on-surface/35 border-b border-white/6 ${tableGrid}`}>
            <div className="w-6" />
            <div className="min-w-0 truncate">Command</div>
            <div className="min-w-0 truncate">Keybinding</div>
            <div className="min-w-0 truncate hidden sm:block">When</div>
            <div className="min-w-0 truncate">Source</div>
          </div>

          <div className="w-full overflow-y-auto" style={{ scrollbarWidth: "thin" }}>
            {filtered.length === 0 ? (
              <div className="flex items-center justify-center py-8 text-[12px] text-on-surface/30">
                No keybindings match your search
              </div>
            ) : (
              filtered.map((kb) => {
                const keys = getKeys(kb);
                return (
                  <div key={kb.id} className={`items-center overflow-hidden text-[12px] px-3 py-2 group transition-colors border-b border-white/4 ${tableGrid}`}>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditingId(kb.id)}
                      className="w-6 h-6 opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Edit keybinding"
                    >
                      <Pencil size={11} />
                    </Button>

                    <div className="min-w-0 truncate text-on-surface">
                      {kb.command}
                    </div>

                    <div className="min-w-0 flex justify-start">
                      <kbd className="min-w-0 max-w-full truncate px-1.5 py-0.5 rounded text-[11px] font-mono bg-primary/10 text-primary border border-primary/15">
                        {keys}
                      </kbd>
                    </div>

                    <div className="min-w-0 truncate text-left text-[11px] text-on-surface/40 hidden sm:block">
                      {kb.when}
                    </div>

                    <div className="min-w-0 flex justify-start">
                      {keybindingOverrides[kb.id] ? (
                        <span className="text-[11px] px-1.5 py-0.5 rounded font-medium bg-[rgba(255,183,77,0.1)] text-[#FFB74D]">
                          Changed
                        </span>
                      ) : (
                        <span className="text-[11px] text-on-surface/25">
                          System
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {editingKb && (
        <KeyCaptureModal
          label={editingKb.command}
          currentKeys={getKeys(editingKb)}
          defaultKeys={formatKeybinding(editingKb.keys)}
          onSave={(keys) => {
            setKeybindingOverride(editingKb.id, keys);
            setEditingId(null);
          }}
          onReset={() => {
            resetKeybindingOverride(editingKb.id);
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  );
}

function KeyCaptureModal({
  label,
  currentKeys,
  defaultKeys,
  onSave,
  onReset,
  onClose,
}: {
  label: string;
  currentKeys: string;
  defaultKeys: string;
  onSave: (keys: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [capturedKeys, setCapturedKeys] = useState(currentKeys);
  const captureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    captureRef.current?.focus();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") onClose();
    else if (e.key === "Enter") onSave(capturedKeys);
    else setCapturedKeys((current) => pressedKeybinding(e) ?? current);
  };

  return (
    <Modal open onClose={onClose} title="Keybinding">
      <div className="flex items-center gap-2 mb-3">
        <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-primary/10 text-primary">
          Keybinding
        </span>
        <span className="text-[13px] font-semibold truncate text-on-surface">
          {label}
        </span>
      </div>

      <div
        ref={captureRef}
        tabIndex={0}
        className="flex items-center justify-center h-12 rounded-lg mb-2 cursor-text select-none outline-none transition-colors bg-white/3 border border-primary/30"
        onKeyDown={handleKeyDown}
      >
        <span className="text-[14px] font-mono tracking-wide text-primary">
          {capturedKeys}
        </span>
      </div>

      <p className="text-[11px] mb-4 text-on-surface/35">
        Press the desired key combination, then press Enter or click Save.
      </p>

      <div className="flex items-center justify-end gap-2">
        {currentKeys !== defaultKeys && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onReset}
          >
            <RotateCw size={12} />
            Reset
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => onSave(capturedKeys)}
        >
          Save
        </Button>
      </div>
    </Modal>
  );
}
