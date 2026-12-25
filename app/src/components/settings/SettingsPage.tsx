import type { ProviderName } from "@aurora/types";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAppConfig } from "../../hooks/useAppConfig";
import { useSettingsDraft } from "../../hooks/useSettingsDraft";
import { useTauriEvent } from "../../hooks/useTauriEvent";
import { getProvider } from "../../lib/providers";
import { SHOW_SETTING_EVENT, type SettingsSection, type SettingsTarget } from "../../lib/settings";
import { Button } from "../ui/Button";
import { WindowControls } from "../ui/WindowControls";
import AboutSettingsView from "./AboutSettingsView";
import AccountsSettingsView from "./AccountsSettingsView";
import AISettingsView from "./AISettingsView";
import AppearanceSettingsView from "./AppearanceSettingsView";
import CloudSettingsView from "./CloudSettingsView";
import EditorSettingsView from "./EditorSettingsView";
import KeybindingsSettingsView from "./KeybindingsSettingsView";
import PermissionsSettingsView from "./PermissionsSettingsView";
import { ProviderDetailView } from "./ProviderDetailView";
import { type BreadcrumbItem, Breadcrumbs, SettingsContext } from "./SettingsShared";
import WindowSettingsView from "./WindowSettingsView";
import WorkspaceSettingsView from "./WorkspaceSettingsView";

const FLASH_MS = 1500;

interface Page {
  section: SettingsSection;
  id: string;
  label: string;
  view: ReactNode;
}

const SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: "general", label: "General" },
  { id: "agent", label: "Agent" },
  { id: "user", label: "User" },
  { id: "about", label: "About" },
];

const FIRST_PAGE: Page = { section: "general", id: "window", label: "Window", view: <WindowSettingsView /> };

const PAGES: Page[] = [
  FIRST_PAGE,
  { section: "general", id: "editor", label: "Editor", view: <EditorSettingsView /> },
  { section: "general", id: "workspace", label: "Workspace", view: <WorkspaceSettingsView /> },
  { section: "general", id: "appearance", label: "Appearance", view: <AppearanceSettingsView /> },
  { section: "general", id: "keybindings", label: "Keybindings", view: <KeybindingsSettingsView /> },
  { section: "agent", id: "ai", label: "AI Providers", view: <AISettingsView /> },
  { section: "agent", id: "permissions", label: "Permissions", view: <PermissionsSettingsView /> },
  { section: "user", id: "account", label: "Account", view: <AccountsSettingsView /> },
  { section: "user", id: "cloud", label: "Cloud", view: <CloudSettingsView /> },
  { section: "about", id: "about", label: "About", view: <AboutSettingsView /> },
];

/** What the window was opened for. */
const query = new URLSearchParams(window.location.search);

export default function SettingsPage() {
  useAppConfig();
  const { draft, updateDraft, setActiveProvider, ...changes } = useSettingsDraft();
  const [pageId, setPageId] = useState(query.get("sub") ?? FIRST_PAGE.id);
  const [providerPage, setProviderPage] = useState<ProviderName | null>(null);
  const [shownSetting, setShownSetting] = useState(query.get("element"));
  const contentRef = useRef<HTMLDivElement>(null);

  const page = PAGES.find(({ id }) => id === pageId) ?? FIRST_PAGE;
  const sectionLabel = SECTIONS.find(({ id }) => id === page.section)?.label ?? "";

  const openPage = (id: string) => {
    setPageId(id);
    setProviderPage(null);
  };

  useTauriEvent<SettingsTarget>(SHOW_SETTING_EVENT, ({ sub, element }) => {
    openPage(sub);
    setShownSetting(element ?? null);
  });

  const isLoaded = draft !== undefined;
  useEffect(() => {
    if (!isLoaded || !shownSetting) return;
    const element = contentRef.current?.querySelector(`#${CSS.escape(shownSetting)}`);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    element?.classList.add("setting-flash");
    const timer = setTimeout(() => setShownSetting(null), FLASH_MS);
    return () => {
      clearTimeout(timer);
      element?.classList.remove("setting-flash");
    };
  }, [shownSetting, pageId, isLoaded]);

  if (!draft) return <div className="h-screen bg-[#0A0D14]" />;

  const breadcrumbs: BreadcrumbItem[] = [
    { label: "Settings" },
    { label: sectionLabel },
    ...(providerPage
      ? [
          { label: "AI Providers", onClick: () => setProviderPage(null) },
          { label: getProvider(providerPage).displayName },
        ]
      : [{ label: page.label }]),
  ];

  return (
    <SettingsContext.Provider
      value={{ draft, updateDraft, setActiveProvider, openProvider: setProviderPage }}
    >
      <div className="h-screen flex flex-col overflow-hidden select-none bg-[#0A0D14] text-[#E8EAF0]">
        <header
          data-tauri-drag-region
          className="flex items-center justify-between pl-3 shrink-0 border-b border-white/[0.05]"
        >
          <span className="text-xs font-semibold tracking-wider text-[rgba(232,234,240,0.4)]">Aurora Settings</span>
          <WindowControls />
        </header>
        <div className="flex flex-1 min-h-0">
          <nav className="w-52 shrink-0 flex flex-col py-3 px-2 overflow-y-auto border-r border-white/[0.06] bg-[rgba(15,19,26,0.6)]">
            {SECTIONS.map((section) => (
              <div key={section.id} className="mb-3">
                <div className="px-3 py-1.5 text-xs text-on-surface-variant/50">{section.label}</div>
                {PAGES.filter((candidate) => candidate.section === section.id).map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => openPage(id)}
                    className={`mt-0.5 w-full px-3 py-1.5 text-sm text-left transition-all cursor-pointer rounded-sm border hover:bg-white/[0.04] ${
                      id === page.id ? "bg-white/[0.04] border-white/[0.08]" : "border-transparent"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <div className="flex-1 flex flex-col min-h-0 min-w-0">
            <div ref={contentRef} className="flex-1 overflow-y-auto p-6">
              <Breadcrumbs items={breadcrumbs} />
              {providerPage ? (
                <ProviderDetailView key={providerPage} name={providerPage} onClose={() => setProviderPage(null)} />
              ) : (
                page.view
              )}
            </div>
            <ChangesBar {...changes} />
          </div>
        </div>
      </div>
    </SettingsContext.Provider>
  );
}

type ChangesBarProps = Pick<
  ReturnType<typeof useSettingsDraft>,
  "isUnsaved" | "isUnapplied" | "busyWith" | "apply" | "save"
>;

function ChangesBar({ isUnsaved, isUnapplied, busyWith, apply, save }: ChangesBarProps) {
  if (!isUnsaved && !isUnapplied) return null;
  return (
    <div className="shrink-0 px-6 py-3 flex items-center justify-end gap-2 border-t border-white/[0.06]">
      {isUnsaved && <span className="mr-1 text-[11px] text-[rgba(232,234,240,0.35)]">Unsaved changes</span>}
      <Button variant="secondary" onClick={apply} disabled={busyWith !== null || !isUnapplied}>
        {busyWith === "apply" ? "Applying..." : "Apply"}
      </Button>
      <Button onClick={save} disabled={busyWith !== null || !isUnsaved}>
        {busyWith === "save" ? "Saving..." : "Save"}
      </Button>
    </div>
  );
}
