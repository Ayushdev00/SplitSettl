import * as React from "react";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  className?: string;
  showWordmark?: boolean;
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
}

const ICON_SIZES = {
  sm: 28,
  md: 32,
  lg: 42,
};

/**
 * splitsettl. brand mark and wordmark:
 * mint-emerald squircle with opposing settlement arrows + "splitsettl." wordmark.
 */
export function SplitSettlLogo({
  className,
  showWordmark = true,
  showTagline = false,
  size = "md",
}: BrandLogoProps) {
  const px = ICON_SIZES[size];

  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <svg
        width={px}
        height={px}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Mint-emerald rounded squircle */}
        <rect x="2" y="2" width="36" height="36" rx="10" fill="#2EE59D" />

        {/* Top right-pointing arrow */}
        <path
          d="M11 14.5H27.5M27.5 14.5L22.5 9.8M27.5 14.5L22.5 19.2"
          stroke="#0C0E12"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Bottom left-pointing arrow */}
        <path
          d="M29 25.5H12.5M12.5 25.5L17.5 20.8M12.5 25.5L17.5 30.2"
          stroke="#0C0E12"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              "font-bold tracking-tight text-foreground lowercase",
              size === "lg" ? "text-xl" : size === "sm" ? "text-[16px]" : "text-[17px]"
            )}
          >
            split<span className="text-accent">settl.</span>
          </span>
          {showTagline && (
            <span className="mt-1 text-[11px] font-normal text-muted-foreground">
              Split. Settle. Repeat.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export const SplitSmartLogo = SplitSettlLogo;
