import { computeGroupLedger, type ExpenseGroup } from "@/lib/group-ledger";

export interface GroupBudgetConfig {
  groupId: string;
  limitPaise: number;
  startDateIso: string;
  endDateIso: string;
}

export interface BudgetMetrics {
  limitPaise: number;
  spentPaise: number;
  remainingPaise: number;
  utilizationPct: number;
  totalDays: number;
  elapsedDays: number;
  avgDailyPaise: number;
  projectedTotalPaise: number;
  isOverBudget: boolean;
  isProjectedOverBudget: boolean;
}

export interface CategoryBreakdownItem {
  category: string;
  amountPaise: number;
  amountRupees: number;
  count: number;
}

export interface MemberChartPoint {
  name: string;
  paidRupees: number;
  shareRupees: number;
}

export interface SpendingAlert {
  expenseId: string;
  groupName: string;
  title: string;
  amountPaise: number;
  groupAveragePaise: number;
  ratio: number;
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return 1;
  }
  return Math.max(1, Math.floor((end - start) / 86400000) + 1);
}

/**
 * Computes budget utilization and a simple linear mathematical run-rate projection.
 * Note: This is a deterministic arithmetic run-rate estimate, not a machine-learning forecast.
 */
export function computeBudgetMetrics(
  spentPaise: number,
  config: GroupBudgetConfig,
  referenceDateIso: string
): BudgetMetrics {
  const totalDays = diffDaysInclusive(config.startDateIso, config.endDateIso);
  const rawElapsed =
    referenceDateIso < config.startDateIso
      ? 1
      : Math.min(
          totalDays,
          diffDaysInclusive(config.startDateIso, referenceDateIso)
        );

  const elapsedDays = Math.max(1, rawElapsed);
  const remainingPaise = config.limitPaise - spentPaise;
  const utilizationPct =
    config.limitPaise > 0
      ? Math.round((spentPaise / config.limitPaise) * 100)
      : 0;

  const avgDailyPaise = Math.round(spentPaise / elapsedDays);
  const projectedTotalPaise = avgDailyPaise * totalDays;

  return {
    limitPaise: config.limitPaise,
    spentPaise,
    remainingPaise,
    utilizationPct,
    totalDays,
    elapsedDays,
    avgDailyPaise,
    projectedTotalPaise,
    isOverBudget: config.limitPaise > 0 && spentPaise > config.limitPaise,
    isProjectedOverBudget:
      config.limitPaise > 0 && projectedTotalPaise > config.limitPaise,
  };
}

/**
 * Aggregates expense totals by category for interactive Recharts breakdown.
 */
export function computeCategoryBreakdown(
  groups: ExpenseGroup[]
): CategoryBreakdownItem[] {
  const map = new Map<string, { paise: number; count: number }>();

  for (const g of groups) {
    for (const exp of g.expenses) {
      const cat = exp.category.trim() || "General";
      const existing = map.get(cat) ?? { paise: 0, count: 0 };
      map.set(cat, {
        paise: existing.paise + exp.totalPaise,
        count: existing.count + 1,
      });
    }
  }

  return Array.from(map.entries())
    .map(([category, data]) => ({
      category,
      amountPaise: data.paise,
      amountRupees: Number((data.paise / 100).toFixed(2)),
      count: data.count,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise);
}

/**
 * Builds paid vs fair-share comparison points for members in a group.
 */
export function computeMemberChartSeries(
  group: ExpenseGroup
): MemberChartPoint[] {
  const ledger = computeGroupLedger(group);
  return ledger.memberSummaries.map((m) => ({
    name: m.name,
    paidRupees: Number((m.totalPaidPaise / 100).toFixed(2)),
    shareRupees: Number((m.totalOwedPaise / 100).toFixed(2)),
  }));
}

/**
 * Flags expenses that exceed 1.75x the group average (rule-based threshold, minimum ₹500).
 */
export function detectRuleBasedAnomalies(
  groups: ExpenseGroup[]
): SpendingAlert[] {
  const alerts: SpendingAlert[] = [];

  for (const g of groups) {
    if (g.expenses.length < 2) continue;
    const total = g.expenses.reduce((acc, e) => acc + e.totalPaise, 0);
    const avg = Math.round(total / g.expenses.length);
    if (avg <= 0) continue;

    for (const exp of g.expenses) {
      const ratio = exp.totalPaise / avg;
      if (ratio >= 1.75 && exp.totalPaise >= 50000) {
        alerts.push({
          expenseId: exp.id,
          groupName: g.name,
          title: exp.title,
          amountPaise: exp.totalPaise,
          groupAveragePaise: avg,
          ratio: Number(ratio.toFixed(1)),
        });
      }
    }
  }

  return alerts.sort((a, b) => b.amountPaise - a.amountPaise);
}

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Generates an RFC-4180 compliant CSV export of group expenses.
 */
export function buildExpensesCsv(groups: ExpenseGroup[]): string {
  const header = [
    "Date",
    "Group",
    "Title",
    "Category",
    "Amount_INR",
    "Split_Method",
    "Payers",
  ].join(",");

  const rows: string[] = [header];

  for (const g of groups) {
    const nameMap = new Map(g.members.map((m) => [m.id, m.name]));
    for (const exp of g.expenses) {
      const payersText = exp.payers
        .map(
          (p) =>
            `${nameMap.get(p.memberId) ?? "Member"} (${(p.paidPaise / 100).toFixed(2)})`
        )
        .join("; ");

      rows.push(
        [
          escapeCsvField(exp.dateIso),
          escapeCsvField(g.name),
          escapeCsvField(exp.title),
          escapeCsvField(exp.category),
          (exp.totalPaise / 100).toFixed(2),
          escapeCsvField(exp.splitMethod),
          escapeCsvField(payersText),
        ].join(",")
      );
    }
  }

  return rows.join("\n");
}
