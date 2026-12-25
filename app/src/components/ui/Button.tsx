import type { ButtonHTMLAttributes } from "react";

const VARIANTS = {
  primary: "bg-[#4F8CFF] text-white enabled:hover:bg-[#3B78EB]",
  secondary: "border border-white/[0.08] bg-white/[0.05] text-[rgba(232,234,240,0.8)] enabled:hover:bg-white/[0.08] enabled:hover:text-white",
  danger: "bg-[#FF6B6B] text-white enabled:hover:bg-[#EB5757]",
  ghost: "text-[rgba(232,234,240,0.8)] enabled:hover:bg-white/[0.05] enabled:hover:text-white",
};

const SIZES = {
  sm: "px-2.5 py-1 text-[11px]",
  md: "px-3 py-1.5 text-[12px]",
  icon: "p-1.5 text-[11px]",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

export function Button({ variant = "primary", size = "md", className = "", ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`font-medium rounded-sm transition-all duration-150 flex items-center justify-center gap-1.5 enabled:cursor-pointer enabled:active:scale-[0.98] disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  );
}
