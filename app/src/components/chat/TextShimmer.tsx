import type { ReactNode } from "react";

/** Text with a light that moves over it, for work in progress. */
export function TextShimmer({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={`bg-size-[200%_auto] bg-clip-text font-medium text-transparent bg-[linear-gradient(to_right,var(--muted-foreground)_30%,var(--foreground)_50%,var(--muted-foreground)_70%)] animate-[shimmer_4s_infinite_linear] ${className}`}
    >
      {children}
    </span>
  );
}
