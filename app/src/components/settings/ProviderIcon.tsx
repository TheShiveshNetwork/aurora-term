import type { ProviderName } from "@aurora/types";
import { getProvider } from "../../lib/providers";

interface ProviderIconProps {
  name: ProviderName;
  size?: number;
  className?: string;
}

export function ProviderIcon({ name, size = 20, className = "" }: ProviderIconProps) {
  const info = getProvider(name);
  return (
    <svg
      role="img"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      className={className}
      fill={info.brandColor}
    >
      <path d={info.iconPath} />
    </svg>
  );
}
