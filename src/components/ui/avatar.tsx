import * as React from "react";
import { getInitials } from "@/lib/group-ledger";
import { cn } from "@/lib/utils";

const AVATAR_TONES = [
  "bg-emerald-500/15 text-emerald-500 border-emerald-500/25",
  "bg-sky-500/15 text-sky-400 border-sky-500/25",
  "bg-amber-500/15 text-amber-400 border-amber-500/25",
  "bg-violet-500/15 text-violet-400 border-violet-500/25",
  "bg-rose-500/15 text-rose-400 border-rose-500/25",
];

function toneForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];
}

interface MemberAvatarProps {
  name: string;
  size?: "xs" | "sm" | "md";
  className?: string;
}

/**
 * Deterministic colored initials avatar for group members.
 */
export function MemberAvatar({
  name,
  size = "sm",
  className,
}: MemberAvatarProps) {
  const sizeClass =
    size === "xs"
      ? "h-6 w-6 text-[10px]"
      : size === "md"
      ? "h-9 w-9 text-xs"
      : "h-7 w-7 text-[11px]";

  return (
    <span
      title={name}
      aria-label={name}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full border font-semibold select-none",
        sizeClass,
        toneForName(name),
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}

/**
 * Overlapping avatar stack for group headers and cards.
 */
export function AvatarStack({
  names,
  max = 4,
}: {
  names: string[];
  max?: number;
}) {
  const visible = names.slice(0, max);
  const extra = names.length - visible.length;

  return (
    <div className="flex items-center -space-x-2">
      {visible.map((name, idx) => (
        <MemberAvatar
          key={`${name}-${idx}`}
          name={name}
          size="xs"
          className="ring-2 ring-surface"
        />
      ))}
      {extra > 0 && (
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface-elevated text-[10px] font-semibold text-muted-foreground ring-2 ring-surface">
          +{extra}
        </span>
      )}
    </div>
  );
}
