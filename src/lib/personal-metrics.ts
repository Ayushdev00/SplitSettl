import { computeGroupLedger, type ExpenseGroup } from "@/lib/group-ledger";

export type TrendRange = "weekly" | "monthly" | "yearly";

export interface PersonalOverviewMetrics {
  netBalancePaise: number;
  owedToYouPaise: number;
  youOwePaise: number;
  monthlyPersonalSpendPaise: number;
  previousMonthPersonalSpendPaise: number;
  monthlyDeltaPct: number | null;
  pendingSettlementsCount: number;
  activeGroupsCount: number;
}

export interface TrendBucketPoint {
  label: string;
  totalRupees: number;
  personalRupees: number;
}

/**
 * Finds the member ID inside a group matching the active user's display name (case-insensitive).
 */
export function findPersonaMemberId(
  group: ExpenseGroup,
  personaName: string
): string | null {
  const needle = personaName.trim().toLowerCase();
  if (!needle) return null;
  const exact = group.members.find((m) => m.name.trim().toLowerCase() === needle);
  return exact?.id ?? null;
}

/**
 * Computes accurate personal financial metrics across all groups from actual expenses & settlements.
 */
export function computePersonalOverview(
  groups: ExpenseGroup[],
  personaName: string,
  todayIso: string
): PersonalOverviewMetrics {
  let netBalancePaise = 0;
  let owedToYouPaise = 0;
  let youOwePaise = 0;
  let monthlyPersonalSpendPaise = 0;
  let previousMonthPersonalSpendPaise = 0;
  let pendingSettlementsCount = 0;

  const currentMonthPrefix = todayIso.slice(0, 7);
  const [yrStr, moStr] = currentMonthPrefix.split("-");
  const yr = Number(yrStr);
  const mo = Number(moStr);
  const prevYear = mo === 1 ? yr - 1 : yr;
  const prevMonth = mo === 1 ? 12 : mo - 1;
  const prevMonthPrefix = `${prevYear}-${String(prevMonth).padStart(2, "0")}`;

  for (const g of groups) {
    const ledger = computeGroupLedger(g);
    pendingSettlementsCount += ledger.suggestedTransfers.length;

    const myId = findPersonaMemberId(g, personaName);
    if (!myId) continue;

    const mySummary = ledger.memberSummaries.find((s) => s.memberId === myId);
    if (mySummary) {
      netBalancePaise += mySummary.netPaise;
      if (mySummary.netPaise > 0) {
        owedToYouPaise += mySummary.netPaise;
      } else if (mySummary.netPaise < 0) {
        youOwePaise += Math.abs(mySummary.netPaise);
      }
    }

    for (const exp of g.expenses) {
      const myShare =
        exp.splits.find((s) => s.memberId === myId)?.owedPaise ?? 0;
      if (exp.dateIso.startsWith(currentMonthPrefix)) {
        monthlyPersonalSpendPaise += myShare;
      } else if (exp.dateIso.startsWith(prevMonthPrefix)) {
        previousMonthPersonalSpendPaise += myShare;
      }
    }
  }

  const monthlyDeltaPct =
    previousMonthPersonalSpendPaise > 0
      ? Math.round(
          ((monthlyPersonalSpendPaise - previousMonthPersonalSpendPaise) /
            previousMonthPersonalSpendPaise) *
            100
        )
      : null;

  return {
    netBalancePaise,
    owedToYouPaise,
    youOwePaise,
    monthlyPersonalSpendPaise,
    previousMonthPersonalSpendPaise,
    monthlyDeltaPct,
    pendingSettlementsCount,
    activeGroupsCount: groups.length,
  };
}

/**
 * Aggregates real expense totals and personal shares into Weekly, Monthly, or Yearly buckets.
 */
export function computeSpendingTrend(
  groups: ExpenseGroup[],
  personaName: string,
  range: TrendRange
): TrendBucketPoint[] {
  const buckets = new Map<string, { totalPaise: number; personalPaise: number }>();

  for (const g of groups) {
    const myId = findPersonaMemberId(g, personaName);
    for (const exp of g.expenses) {
      const myShare = myId
        ? exp.splits.find((s) => s.memberId === myId)?.owedPaise ?? 0
        : 0;

      let key = exp.dateIso;
      if (range === "monthly") {
        key = exp.dateIso.slice(0, 7); // YYYY-MM
      } else if (range === "yearly") {
        key = exp.dateIso.slice(0, 4); // YYYY
      }

      const current = buckets.get(key) ?? { totalPaise: 0, personalPaise: 0 };
      buckets.set(key, {
        totalPaise: current.totalPaise + exp.totalPaise,
        personalPaise: current.personalPaise + myShare,
      });
    }
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([label, val]) => ({
      label,
      totalRupees: Number((val.totalPaise / 100).toFixed(2)),
      personalRupees: Number((val.personalPaise / 100).toFixed(2)),
    }));
}
