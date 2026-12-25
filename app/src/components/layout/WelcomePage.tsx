import type { ReactNode } from "react";
import auroraIcon from "/static/aurora-icon.png";
import { getEffectiveKeybinding, type KeybindingId } from "../../lib/keybindings";
import { useSettingsStore } from "../../stores/useSettingsStore";

interface WelcomePageProps {
  title: string;
  description: ReactNode;
  actions: ReactNode;
  tips: { icon: ReactNode; text: ReactNode }[];
}

/** What is shown as long as nothing is open. */
export function WelcomePage({ title, description, actions, tips }: WelcomePageProps) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="min-h-full flex flex-col items-center justify-center p-8 max-w-3xl w-full mx-auto text-on-surface select-none">
        <img src={auroraIcon} alt="" className="w-32 h-32 rounded-[6px] shrink-0 object-contain" />
        <h2 className="text-xl font-bold tracking-tight mt-5">{title}</h2>
        <p className="text-sm text-center text-on-surface-variant/60 mt-1.5 leading-relaxed">{description}</p>
        <hr className="w-full my-8 border-outline" />
        <Section title="Get Started">
          <div className="flex gap-4">{actions}</div>
        </Section>
        <hr className="w-full my-8 border-outline" />
        <Section title="Tips">
          <ul className="flex flex-col gap-4 text-xs text-gray-400 leading-relaxed">
            {tips.map(({ icon, text }, index) => (
              <li key={index} className="flex gap-3 items-start">
                <span className="text-gray-500 shrink-0">{icon}</span>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 w-full">
      <h3 className="text-sm font-medium leading-relaxed">{title}</h3>
      {children}
    </section>
  );
}

interface WelcomeActionProps {
  label: string;
  icon: ReactNode;
  shortcut: KeybindingId;
  onClick: () => void;
}

export function WelcomeAction({ label, icon, shortcut, onClick }: WelcomeActionProps) {
  return (
    <button
      onClick={onClick}
      className="group flex items-start gap-4 p-4 w-full rounded-md bg-white/[0.02] border border-white/5 hover:bg-white/[0.05] hover:border-white/10 active:scale-[0.98] transition-all duration-200 cursor-pointer text-left"
    >
      <span className="shrink-0 text-blue-400 group-hover:text-blue-300 transition-colors">{icon}</span>
      <span className="flex flex-col gap-2">
        <span className="text-sm font-medium text-gray-200 group-hover:text-white transition-colors">{label}</span>
        <Shortcut id={shortcut} />
      </span>
    </button>
  );
}

export function Shortcut({ id }: { id: KeybindingId }) {
  const overrides = useSettingsStore((state) => state.keybindingOverrides);
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-gray-400">
      {getEffectiveKeybinding(id, overrides)
        .split("+")
        .map((key) => (
          <kbd key={key} className="px-1.5 py-0.5 rounded bg-white/[0.03] border border-white/5 shadow-sm">
            {key}
          </kbd>
        ))}
    </span>
  );
}
