import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { useAppShellStore, type SideSection } from "../../stores/useAppShellStore";
import { MenuView, MenuViewItem } from "../ui/MenuView";
import { IconButton } from "../ui/IconButton";
import { SECTIONS } from "./sections";

/** Lets the user choose which sections the sidebar has. */
export function SectionMenu({ unavailable }: { unavailable: SideSection[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const sectionVisibility = useAppShellStore((state) => state.sectionVisibility);
  const toggleSection = useAppShellStore((state) => state.toggleSection);

  return (
    <div id="sidebar-section-menu" className="relative">
      <IconButton title="Sections" onClick={() => setIsOpen((previous) => !previous)}>
        <MoreHorizontal size={13} />
      </IconButton>
      <MenuView
        variant="secondary"
        open={isOpen}
        onClose={() => setIsOpen(false)}
        triggerSelector="#sidebar-section-menu"
        className="absolute right-0 top-full mt-1 w-40"
      >
        {SECTIONS.map(({ id, label }) => (
          <MenuViewItem
            key={id}
            variant="secondary"
            checked={sectionVisibility[id]}
            disabled={unavailable.includes(id)}
            onClick={() => {
              toggleSection(id);
              setIsOpen(false);
            }}
          >
            {label}
          </MenuViewItem>
        ))}
      </MenuView>
    </div>
  );
}
