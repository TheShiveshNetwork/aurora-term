import { DEFAULT_KEYBINDINGS, getEffectiveKeybinding, pressedKeybinding, type KeyLike } from "../keybindings";
import { useSettingsStore } from "../../stores/useSettingsStore";

// Keyboard enhancement protocol the TUI negotiated. "legacy" means none was
// requested, so a distinguishable modified key cannot be emitted (matches
// xterm.js, which collapses modified Enter to \r).
export type KbMode = "legacy" | "csi-u" | "kitty";

function modifierBits(e: KeyLike): number {
  return (e.shiftKey ? 1 : 0) + (e.altKey ? 2 : 0) + (e.ctrlKey ? 4 : 0) + (e.metaKey ? 8 : 0);
}

// CSI-u (fixterms / libtermkey / modifyOtherKeys DEC 1036). Modifier param is
// 1 + sum of Shift(1) + Alt(2) + Ctrl(4) + Meta(8).
function csiU(base: number, e: KeyLike): string {
  return `\x1b[${base};${modifierBits(e) + 1}u`;
}

// Kitty keyboard protocol (DEC 9001). Same modifier bits but WITHOUT the +1 and
// prefixed with `<`.
function kitty(base: number, e: KeyLike): string {
  return `\x1b[<${base};${modifierBits(e)}u`;
}

// Unmodified Enter is always a bare \r. Modified Enter is encoded in whatever
// keyboard protocol the program negotiated, so that it can tell the keys apart.
// Without a protocol there is no way to do so, and xterm.js sends \r as well.
function modifiedEnterToPtyData(e: KeyLike, mode: KbMode): string {
  if (e.key !== "Enter") return "\r";
  if (!e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) return "\r";
  if (mode === "kitty") return kitty(13, e);
  if (mode === "csi-u") return csiU(13, e);
  return "\r";
}

export function mapKeyToPtyData(e: KeyLike, kbMode: KbMode = "legacy"): string | null {
  if (e.key === "Enter") return modifiedEnterToPtyData(e, kbMode);
  if (e.key === "Backspace") return "\x7f";
  if (e.key === "Tab") return "\t";
  if (e.key === "Escape") return "\x1b";

  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) {
    const lower = e.key.toLowerCase();
    if (lower.length === 1) {
      const code = lower.charCodeAt(0);
      if (code >= 97 && code <= 122) return String.fromCharCode(code - 96);
    }
    if (e.key === "[") return "\x1b";
    if (e.key === "\\") return "\x1c";
    if (e.key === "]") return "\x1d";
    if (e.key === "2") return "\x00";
    if (e.key === "6") return "\x1e";
    if (e.key === "7") return "\x1f";
    if (e.key === "8") return "\x7f";
    if (e.key === "-" || e.key === "_") return "\x1f";
    if (e.key === "/" || e.key === "?") return "\x1f";
    if (e.key === " ") return "\x00";
  }

  if (e.ctrlKey && e.shiftKey) return null;

  const special: Record<string, string> = {
    ArrowUp: "\x1b[A",
    ArrowDown: "\x1b[B",
    ArrowRight: "\x1b[C",
    ArrowLeft: "\x1b[D",
    Home: "\x1b[H",
    End: "\x1b[F",
    PageUp: "\x1b[5~",
    PageDown: "\x1b[6~",
    Delete: "\x1b[3~",
    Insert: "\x1b[2~",
    F1: "\x1bOP",
    F2: "\x1bOQ",
    F3: "\x1bOR",
    F4: "\x1bOS",
  };
  if (special[e.key]) return special[e.key];

  if (e.altKey && e.key.length === 1) return `\x1b${e.key}`;

  if (e.key.length === 1) return e.key;

  return null;
}

/** Shortcuts that work everywhere have to stay out of the terminal. */
export function isGlobalAppShortcut(event: KeyLike): boolean {
  const pressed = pressedKeybinding(event);
  const overrides = useSettingsStore.getState().keybindingOverrides;
  return DEFAULT_KEYBINDINGS.some(
    (binding) => binding.when === "Global" && getEffectiveKeybinding(binding.id, overrides) === pressed,
  );
}
