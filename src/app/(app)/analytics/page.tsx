"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Download, Info, TrendingUp } from "lucide-react";
import {
  buildExpensesCsv,
  computeBudgetMetrics,
  computeCategoryBreakdown,
  computeMemberChartSeries,
  detectRuleBasedAnomalies,
  type GroupBudgetConfig,
} from "@/lib/budget-analytics";
import { computeGroupLedger } from "@/lib/group-ledger";
import { useLocalBudgets } from "@/lib/local-budgets-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import { computePersonalOverview } from "@/lib/personal-metrics";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

/**
 * Polished Budgets & Analytics page with group budget pacing, Recharts breakdowns,
 * largest expenses, group-wise spending comparison, and CSV export.
 */
export default function AnalyticsPage() {
  const { groups } = useLocalGroups();
  const { budgetsByGroup, setGroupBudget } = useLocalBudgets();
  const { profile } = useLocalProfile();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  const [selectedGroupId, setSelectedGroupId] = React.useState<string>(
    groups[0]?.id ?? ""
  );
  const activeGroup =
    groups.find((g) => g.id === selectedGroupId) ?? groups[0];

  const monthStartIso = `${todayIso.slice(0, 7)}-01`;

  const activeBudget: GroupBudgetConfig = React.useMemo(() => {
    if (!activeGroup) {
      return {
        groupId: "",
        limitPaise: 500000,
        startDateIso: monthStartIso,
        endDateIso: todayIso,
      };
    }
    return (
      budgetsByGroup[activeGroup.id] ?? {
        groupId: activeGroup.id,
        limitPaise: 600000,
        startDateIso: monthStartIso,
        endDateIso: `${todayIso.slice(0, 7)}-31`,
      }
    );
  }, [activeGroup, budgetsByGroup, monthStartIso, todayIso]);

  const groupSpentPaise = activeGroup
    ? activeGroup.expenses.reduce((acc, e) => acc + e.totalPaise, 0)
    : 0;

  const budgetMetrics = React.useMemo(
    () => computeBudgetMetrics(groupSpentPaise, activeBudget, todayIso),
    [groupSpentPaise, activeBudget, todayIso]
  );

  const overview = React.useMemo(
    () => computePersonalOverview(groups, profile.displayName, todayIso),
    [groups, profile.displayName, todayIso]
  );

  const categoryData = React.useMemo(
    () => computeCategoryBreakdown(activeGroup ? [activeGroup] : groups),
    [activeGroup, groups]
  );

  const memberSeries = React.useMemo(
    () => (activeGroup ? computeMemberChartSeries(activeGroup) : []),
    [activeGroup]
  );

  const groupComparison = React.useMemo(
    () =>
      groups.map((g) => ({
        name: g.name,
        totalRupees: Number(
          (computeGroupLedger(g).totalSpentPaise / 100).toFixed(2)
        ),
      })),
    [groups]
  );

  const largestExpenses = React.useMemo(() => {
    if (!activeGroup) return [];
    return [...activeGroup.expenses]
      .sort((a, b) => b.totalPaise - a.totalPaise)
      .slice(0, 4);
  }, [activeGroup]);

  const alerts = React.useMemo(
    () => detectRuleBasedAnomalies(activeGroup ? [activeGroup] : groups),
    [activeGroup, groups]
  );

  const updateActiveBudget = (patch: Partial<GroupBudgetConfig>) => {
    if (!activeGroup) return;
    setGroupBudget(activeGroup.id, {
      ...activeBudget,
      ...patch,
    });
  };

  const handleExportCsv = () => {
    const csv = buildExpensesCsv(activeGroup ? [activeGroup] : groups);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `splitsettl-${
      activeGroup?.name.toLowerCase().replace(/\s+/g, "-") ?? "expenses"
    }.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Exported expenses CSV");
  };

  if (!activeGroup) return null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Budgets &amp; Analytics
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track group budget pacing, compare spending across periods, inspect
            largest bills, and export CSV reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeGroup.id}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            aria-label="Select group for analytics"
            className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm text-foreground focus:border-accent focus:outline-none"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5 text-accent" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Budget Planner Bento Card */}
      <Card>
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-accent" />
                Budget Planner — {activeGroup.name}
              </CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Linear arithmetic pace across your defined budget dates
              </p>
            </div>
            <Badge variant={budgetMetrics.isOverBudget ? "negative" : "accent"}>
              {budgetMetrics.utilizationPct}% utilized
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Budget Limit (₹)
              </label>
              <input
                type="number"
                min={100}
                step="100"
                value={activeBudget.limitPaise / 100}
                onChange={(e) =>
                  updateActiveBudget({
                    limitPaise: Math.max(
                      0,
                      Math.round((Number.parseFloat(e.target.value) || 0) * 100)
                    ),
                  })
                }
                className="h-10 w-full rounded-[10px] border border-border bg-background px-3 font-mono text-sm font-semibold tabular-nums focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Period Start
              </label>
              <input
                type="date"
                value={activeBudget.startDateIso}
                onChange={(e) =>
                  updateActiveBudget({ startDateIso: e.target.value })
                }
                className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Period End
              </label>
              <input
                type="date"
                value={activeBudget.endDateIso}
                onChange={(e) =>
                  updateActiveBudget({ endDateIso: e.target.value })
                }
                className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className={cn(
                "h-full transition-[width]",
                budgetMetrics.isOverBudget
                  ? "bg-negative"
                  : budgetMetrics.utilizationPct >= 85
                  ? "bg-warning"
                  : "bg-accent"
              )}
              style={{
                width: `${Math.min(
                  100,
                  Math.max(0, budgetMetrics.utilizationPct)
                )}%`,
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-background p-3.5">
              <span className="text-[11px] text-muted-foreground">Spent</span>
              <p className="mt-1 font-mono text-base font-semibold text-foreground tabular-nums">
                {formatInrFromPaise(budgetMetrics.spentPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <span className="text-[11px] text-muted-foreground">
                Remaining
              </span>
              <p
                className={cn(
                  "mt-1 font-mono text-base font-semibold tabular-nums",
                  budgetMetrics.remainingPaise < 0
                    ? "text-negative"
                    : "text-positive"
                )}
              >
                {formatInrFromPaise(budgetMetrics.remainingPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <span className="text-[11px] text-muted-foreground">
                Avg Daily ({budgetMetrics.elapsedDays}d)
              </span>
              <p className="mt-1 font-mono text-base font-semibold text-foreground tabular-nums">
                {formatInrFromPaise(budgetMetrics.avgDailyPaise)}/d
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background p-3.5">
              <span className="text-[11px] text-muted-foreground">
                Run-Rate Estimate ({budgetMetrics.totalDays}d)
              </span>
              <p
                className={cn(
                  "mt-1 font-mono text-base font-semibold tabular-nums",
                  budgetMetrics.isProjectedOverBudget
                    ? "text-negative"
                    : "text-foreground"
                )}
              >
                {formatInrFromPaise(budgetMetrics.projectedTotalPaise)}
              </p>
            </div>
          </div>

          {(budgetMetrics.isOverBudget || budgetMetrics.isProjectedOverBudget) && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-negative/30 bg-negative/10 px-3.5 py-2.5 text-xs text-negative"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {budgetMetrics.isOverBudget
                  ? `Group spending has exceeded the budget by ${formatInrFromPaise(
                      Math.abs(budgetMetrics.remainingPaise)
                    )}.`
                  : `At ${formatInrFromPaise(
                      budgetMetrics.avgDailyPaise
                    )}/day, projected spending exceeds your period budget.`}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 text-accent" />
              Run-rate estimate is a simple arithmetic projection (not ML).
            </span>
            {overview.monthlyDeltaPct !== null && (
              <span>
                Your personal monthly share: {overview.monthlyDeltaPct >= 0 ? "+" : ""}
                {overview.monthlyDeltaPct}% vs previous month
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Recharts Visualizations */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border pb-3">
            <CardTitle className="text-base">Category Breakdown (₹)</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {categoryData.length === 0 ? (
              <EmptyState
                icon={TrendingUp}
                title="No category data"
                description="Add expenses in this group to see category spending."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="category"
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={{ stroke: "var(--border)" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface)",
                        borderColor: "var(--border)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="amountRupees"
                      name="Amount (₹)"
                      fill="#34D399"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border pb-3">
            <CardTitle className="text-base">
              Member Paid vs. Fair Share (₹)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {memberSeries.length === 0 ? (
              <p className="py-12 text-center text-xs text-muted-foreground">
                No members in selected group.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={memberSeries}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={{ stroke: "var(--border)" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface)",
                        borderColor: "var(--border)",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="paidRupees"
                      name="Paid (₹)"
                      fill="#34D399"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="shareRupees"
                      name="Fair Share (₹)"
                      fill="#6B7280"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Group-Wise Spending, Largest Expenses & Alerts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader className="border-b border-border pb-3">
            <CardTitle className="text-base">Group-Wise Spending</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-4">
            {groupComparison.map((gc) => (
              <div
                key={gc.name}
                className="flex items-center justify-between text-xs"
              >
                <span className="truncate pr-2 font-medium text-foreground">
                  {gc.name}
                </span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatInrFromPaise(Math.round(gc.totalRupees * 100))}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="border-b border-border pb-3">
            <CardTitle className="text-base">Largest Expenses</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border pt-2">
            {largestExpenses.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No expenses in this group yet.
              </p>
            ) : (
              largestExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {exp.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {exp.dateIso}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatInrFromPaise(exp.totalPaise)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="border-b border-border pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-warning" />
              Budget &amp; Anomaly Alerts
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            {alerts.length === 0 ? (
              <p className="py-5 text-xs text-muted-foreground">
                No outlier expenses detected (rule: ≥ 1.75× average and ≥ ₹500).
              </p>
            ) : (
              <div className="divide-y divide-border">
                {alerts.map((al) => (
                  <div
                    key={al.expenseId}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {al.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {al.ratio}× group avg
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-negative tabular-nums">
                      {formatInrFromPaise(al.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
