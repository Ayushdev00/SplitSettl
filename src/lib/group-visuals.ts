import {
  Compass,
  GraduationCap,
  Heart,
  Home,
  Sparkles,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { GroupCategory } from "@/lib/group-ledger";

export interface GroupVisualStyle {
  label: string;
  icon: LucideIcon;
  badgeClass: string;
  coverGradientClass: string;
}

const GROUP_STYLES: Record<GroupCategory, GroupVisualStyle> = {
  trip: {
    label: "Travel & Trip",
    icon: Compass,
    badgeClass: "bg-sky-500/12 text-sky-400 border-sky-500/25",
    coverGradientClass: "from-sky-500/12 via-transparent to-transparent",
  },
  roommates: {
    label: "Roommates",
    icon: Home,
    badgeClass: "bg-emerald-500/12 text-emerald-400 border-emerald-500/25",
    coverGradientClass: "from-emerald-500/12 via-transparent to-transparent",
  },
  friends: {
    label: "Friends",
    icon: Users,
    badgeClass: "bg-violet-500/12 text-violet-400 border-violet-500/25",
    coverGradientClass: "from-violet-500/12 via-transparent to-transparent",
  },
  college: {
    label: "College",
    icon: GraduationCap,
    badgeClass: "bg-amber-500/12 text-amber-400 border-amber-500/25",
    coverGradientClass: "from-amber-500/12 via-transparent to-transparent",
  },
  couple: {
    label: "Couple",
    icon: Heart,
    badgeClass: "bg-rose-500/12 text-rose-400 border-rose-500/25",
    coverGradientClass: "from-rose-500/12 via-transparent to-transparent",
  },
  family: {
    label: "Family",
    icon: UsersRound,
    badgeClass: "bg-teal-500/12 text-teal-400 border-teal-500/25",
    coverGradientClass: "from-teal-500/12 via-transparent to-transparent",
  },
  custom: {
    label: "Custom",
    icon: Sparkles,
    badgeClass: "bg-zinc-500/12 text-zinc-400 border-zinc-500/25",
    coverGradientClass: "from-zinc-500/10 via-transparent to-transparent",
  },
};

export function getGroupVisual(category: GroupCategory): GroupVisualStyle {
  return GROUP_STYLES[category] ?? GROUP_STYLES.custom;
}
