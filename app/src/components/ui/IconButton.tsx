import type { MouseEvent, ReactNode } from "react";

interface IconButtonProps {
  title: string;
  onClick: (event: MouseEvent) => void;
  /** Small ones fit into the rows of a list. */
  size?: "small" | "medium";
  active?: boolean;
  children: ReactNode;
}

const SIZES = { small: "w-5 h-5 [&_svg]:w-3 [&_svg]:h-3", medium: "w-6 h-6" };

export function IconButton({ title, onClick, size = "medium", active = false, children }: IconButtonProps) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`shrink-0 flex items-center justify-center rounded-[6px] cursor-pointer transition-colors hover:bg-white/[0.07] hover:text-[#E8EAF0] ${SIZES[size]} ${
        active ? "bg-white/[0.07] text-[#E8EAF0]" : "text-[rgba(232,234,240,0.4)]"
      }`}
    >
      {children}
    </button>
  );
}
