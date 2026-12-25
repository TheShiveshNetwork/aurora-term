import { createContext, Fragment, type ReactNode, useContext } from "react";
import { ChevronRight } from "lucide-react";
import type { EditorThemeName } from "../../stores/useSettingsStore";
import type { DraftSettings } from "../../lib/settingsDraft";
import type { ProviderName } from "@aurora/types";

interface SettingsContextType {
  draft: DraftSettings;
  updateDraft: (updater: (prev: DraftSettings) => void) => void;
  /** Saves the provider at once. */
  setActiveProvider: (name: ProviderName) => Promise<void>;
  /** Opens the page of a provider. */
  openProvider: (name: ProviderName) => void;
}

export const SettingsContext = createContext<SettingsContextType | null>(null);

export function useSettings(): SettingsContextType {
  const context = useContext(SettingsContext);
  if (!context) throw new Error("useSettings needs a SettingsContext.");
  return context;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 pb-2 border-b border-white/6">
      <span className="text-[13px] font-semibold text-on-surface">{children}</span>
    </div>
  );
}

export function FieldRow({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex flex-col gap-0.5">
        <span className="text-[12px] text-on-surface/65">{label}</span>
        {description && (
          <span className="text-[10px] text-on-surface/35">{description}</span>
        )}
      </div>
      <div className="flex items-center gap-2">
        {children}
      </div>
    </div>
  );
}

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <div className="flex items-center gap-1.5 text-[11px] mb-5 select-none text-on-surface/35">
      {items.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <ChevronRight size={10} className="shrink-0" />
          )}
          {item.onClick ? (
            <button
              onClick={item.onClick}
              className="hover:text-[#E8EAF0]/80 transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ) : (
            <span className={i === items.length - 1 ? "text-[#E8EAF0]/60" : ""}>{item.label}</span>
          )}
        </Fragment>
      ))}
    </div>
  );
}

export const THEME_OPTIONS: { id: EditorThemeName; label: string }[] = [
  { id: "dracula", label: "Dracula" },
  { id: "one-dark", label: "One Dark" },
  { id: "atomone", label: "Atom One" },
  { id: "bespin", label: "Bespin" },
  { id: "github", label: "GitHub Dark" },
  { id: "material", label: "Material" },
  { id: "monokai", label: "Monokai" },
  { id: "nord", label: "Nord" },
  { id: "okaidia", label: "Okaidia" },
  { id: "solarized", label: "Solarized Dark" },
  { id: "tokyo-night", label: "Tokyo Night" },
  { id: "vscode", label: "VS Code Dark" },
  { id: "xcode", label: "Xcode Dark" },
];

export function ErrorText({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="px-2.5 py-1.5 text-[11px] rounded-md text-[#FF6B6B] bg-[rgba(255,107,107,0.08)]">{text}</div>;
}

export function SelectedBadge() {
  return (
    <span className="text-[10px] px-2 py-0.5 rounded-md font-medium tracking-wide bg-blue-500/10 text-blue-400 border border-blue-500/20">
      Selected
    </span>
  );
}
