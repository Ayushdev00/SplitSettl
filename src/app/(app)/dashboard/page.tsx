"use client";

import * as React from "react";
import Link from "next/link";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Plus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { computeCategoryBreakdown } from "@/lib/budget-analytics";
import { computeGroupLedger } from "@/lib/group-ledger";
import { getGroupVisual } from "@/lib/group-visuals";
import { appendActivityLog } from "@/lib/local-activity-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import {
  computePersonalOverview,
  computeSpendingTrend,
  findPersonaMemberId,
  type TrendRange,
} from "@/lib/personal-metrics";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { AvatarStack, MemberAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { useExpenseDrawer } from "@/components/workspace/expense-drawer-context";

/**
 * Bento-grid Dashboard surfacing real personal net balance, owe/owed breakdown,
 * interactive spending trends, group identity cards, recent transactions, and quick settlements.
 */
export default function DashboardPage() {
  const { groups, updateGroups } = useLocalGroups();
  const { profile } = useLocalProfile();
  const { openAddExpense } = useExpenseDrawer();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  const [trendRange, setTrendRange] = React.useState<TrendRange>("monthly");

  const overview = React.useMemo(
    () => computePersonalOverview(groups, profile.displayName, todayIso),
    [groups, profile.displayName, todayIso]
  );

  const trendData = React.useMemo(
    () => computeSpendingTrend(groups, profile.displayName, trendRange),
    [groups, profile.displayName, trendRange]
  );

  const categoryBreakdown = React.useMemo(
    () => computeCategoryBreakdown(groups).slice(0, 4),
    [groups]
  );
  const totalCategoryPaise = categoryBreakdown.reduce(
    (acc, c) => acc + c.amountPaise,
    0
  );

  const groupCards = React.useMemo(
    () =>
      groups.map((group) => {
        const ledger = computeGroupLedger(group);
        const myId = findPersonaMemberId(group, profile.displayName);
        const mySummary = myId
          ? ledger.memberSummaries.find((s) => s.memberId === myId)
          : undefined;
        return {
          group,
          ledger,
          personalNetPaise: mySummary?.netPaise ?? null,
          latestExpense: group.expenses[0] ?? null,
        };
      }),
    [groups, profile.displayName]
  );

  const pendingTransfers = React.useMemo(
    () =>
      groupCards.flatMap(({ group, ledger }) =>
        ledger.suggestedTransfers.map((transfer) => ({
          groupId: group.id,
          groupName: group.name,
          transfer,
        }))
      ),
    [groupCards]
  );

  const recentFeed = React.useMemo(
    () =>
      groups
        .flatMap((g) => {
          const myId = findPersonaMemberId(g, profile.displayName);
          const memberMap = new Map(g.members.map((m) => [m.id, m.name]));
          return g.expenses.map((exp) => ({
            groupId: g.id,
            groupName: g.name,
            expense: exp,
            payerLabel: exp.payers
              .map((p) => memberMap.get(p.memberId) ?? "Member")
              .join(" + "),
            personalSharePaise: myId
              ? exp.splits.find((s) => s.memberId === myId)?.owedPaise ?? 0
              : null,
          }));
        })
        .sort((a, b) => b.expense.dateIso.localeCompare(a.expense.dateIso))
        .slice(0, 6),
    [groups, profile.displayName]
  );

  const handleQuickSettle = (
    groupId: string,
    groupName: string,
    fromId: string,
    fromName: string,
    toId: string,
    toName: string,
    amountPaise: number
  ) => {
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== groupId
          ? g
          : {
              ...g,
              settlements: [
                {
                  id: `stl-dash-${crypto.randomUUID()}`,
                  fromId,
                  toId,
                  amountPaise,
                  dateIso: todayIso,
                  note: "Settled from Dashboard",
                },
                ...g.settlements,
              ],
            }
      )
    );
    appendActivityLog({
      type: "settlement_recorded",
      groupId,
      groupName,
      summary: `${fromName} settled payment to ${toName}`,
      amountPaise,
    });
    showToast(
      `Settled ${formatInrFromPaise(amountPaise)} (${fromName} → ${toName})`
    );
  };

  const netPositive = overview.netBalancePaise >= 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Welcome back, {profile.displayName || "Friend"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {overview.pendingSettlementsCount > 0
              ? `${overview.pendingSettlementsCount} simplified settlement${
                  overview.pendingSettlementsCount === 1 ? "" : "s"
                } across ${overview.activeGroupsCount} active group${
                  overview.activeGroupsCount === 1 ? "" : "s"
                }.`
              : `All ${overview.activeGroupsCount} active groups are completely settled.`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link href="/settlements">
            <Button variant="outline" size="md">
              Settle Up
            </Button>
          </Link>
          <Button type="button" size="md" onClick={() => openAddExpense()}>
            <Plus className="h-4 w-4" />
            Add Expense
          </Button>
        </div>
      </header>

      {/* Bento Financial Overview */}
      <section
        aria-label="Financial overview"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        {/* Prominent Net Balance Hero Bento Card */}
        <Card className="relative overflow-hidden lg:col-span-5">
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 bg-gradient-to-br opacity-70",
              netPositive
                ? "from-emerald-500/10 via-transparent to-transparent"
                : "from-rose-500/10 via-transparent to-transparent"
            )}
          />
          <CardContent className="relative flex h-full flex-col justify-between p-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Your Net Balance
              </span>
              <Badge variant={netPositive ? "accent" : "negative"}>
                {overview.netBalancePaise === 0
                  ? "Settled"
                  : netPositive
                  ? "Net Positive"
                  : "Net Owed"}
              </Badge>
            </div>

            <div className="my-5">
              <p
                className={cn(
                  "font-mono text-4xl font-semibold tracking-tight tabular-nums",
                  overview.netBalancePaise > 0 && "text-positive",
                  overview.netBalancePaise < 0 && "text-negative",
                  overview.netBalancePaise === 0 && "text-foreground"
                )}
              >
                {overview.netBalancePaise === 0
                  ? "₹0"
                  : formatInrFromPaise(overview.netBalancePaise, true)}
              </p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Calculated for{" "}
                <Link
                  href="/settings"
                  className="font-medium text-foreground underline-offset-2 hover:underline"
                >
                  {profile.displayName}
                </Link>{" "}
                across all shared groups
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-border pt-4">
              <div>
                <span className="text-[11px] text-muted-foreground">
                  Owed to you
                </span>
                <p className="mt-0.5 font-mono text-base font-semibold text-positive tabular-nums">
                  {formatInrFromPaise(overview.owedToYouPaise)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-muted-foreground">
                  You owe
                </span>
                <p className="mt-0.5 font-mono text-base font-semibold text-negative tabular-nums">
                  {formatInrFromPaise(overview.youOwePaise)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Supporting Bento Summary Tiles */}
        <div className="grid grid-cols-2 gap-4 lg:col-span-7 sm:grid-cols-3">
          <Card>
            <CardContent className="flex h-full flex-col justify-between p-5">
              <span className="text-xs font-medium text-muted-foreground">
                Owed to You
              </span>
              <div className="mt-3">
                <p className="font-mono text-2xl font-semibold text-positive tabular-nums">
                  {formatInrFromPaise(overview.owedToYouPaise)}
                </p>
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  Incoming balances
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex h-full flex-col justify-between p-5">
              <span className="text-xs font-medium text-muted-foreground">
                You Owe
              </span>
              <div className="mt-3">
                <p className="font-mono text-2xl font-semibold text-negative tabular-nums">
                  {formatInrFromPaise(overview.youOwePaise)}
                </p>
                <span className="mt-1 block text-[11px] text-muted-foreground">
                  Outgoing balances
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="col-span-2 sm:col-span-1">
            <CardContent className="flex h-full flex-col justify-between p-5">
              <span className="text-xs font-medium text-muted-foreground">
                Monthly Share
              </span>
              <div className="mt-3">
                <p className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                  {formatInrFromPaise(overview.monthlyPersonalSpendPaise)}
                </p>
                <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  {overview.monthlyDeltaPct !== null ? (
                    <>
                      {overview.monthlyDeltaPct >= 0 ? (
                        <TrendingUp className="h-3 w-3 text-warning" />
                      ) : (
                        <TrendingDown className="h-3 w-3 text-positive" />
                      )}
                      <span>
                        {overview.monthlyDeltaPct >= 0 ? "+" : ""}
                        {overview.monthlyDeltaPct}% vs last month
                      </span>
                    </>
                  ) : (
                    <span>This month&apos;s personal share</span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex h-full flex-col justify-between p-5">
              <span className="text-xs font-medium text-muted-foreground">
                Active Groups
              </span>
              <div className="mt-3 flex items-end justify-between">
                <p className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                  {overview.activeGroupsCount}
                </p>
                <Link
                  href="/groups"
                  className="text-xs font-medium text-accent hover:underline"
                >
                  View all →
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card className="col-span-1 sm:col-span-2">
            <CardContent className="flex h-full flex-col justify-between p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Pending Settlements
                </span>
                <Link
                  href="/settlements"
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Settle up →
                </Link>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <p className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                  {overview.pendingSettlementsCount}
                </p>
                <span className="text-xs text-muted-foreground">
                  simplified transfer
                  {overview.pendingSettlementsCount === 1 ? "" : "s"} remaining
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Spending Analytics Bento Row */}
      <section
        aria-label="Spending analytics"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
            <div>
              <CardTitle className="text-base">Spending Trend</CardTitle>
              <p className="text-xs text-muted-foreground">
                Group total vs. your personal share over time
              </p>
            </div>
            <div className="inline-flex rounded-[10px] border border-border bg-background p-0.5">
              {(["weekly", "monthly", "yearly"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTrendRange(r)}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer",
                    trendRange === r
                      ? "bg-surface-elevated text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {trendData.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No spending history yet"
                description="Add your first expense to unlock interactive weekly, monthly, and yearly trends."
                action={
                  <Button size="sm" onClick={() => openAddExpense()}>
                    Add Expense
                  </Button>
                }
              />
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={trendData}
                    margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#34D399" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#34D399" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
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
                        color: "var(--foreground)",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="totalRupees"
                      name="Group Total (₹)"
                      stroke="#34D399"
                      strokeWidth={2}
                      fill="url(#totalGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="personalRupees"
                      name="Your Share (₹)"
                      stroke="#9CA3AF"
                      strokeWidth={1.75}
                      fill="transparent"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">By Category</CardTitle>
              <Link
                href="/analytics"
                className="text-xs font-medium text-accent hover:underline"
              >
                Details →
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 pt-5">
            {categoryBreakdown.length === 0 ? (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No categorized expenses yet.
              </p>
            ) : (
              categoryBreakdown.map((cat) => {
                const pct =
                  totalCategoryPaise > 0
                    ? Math.round((cat.amountPaise / totalCategoryPaise) * 100)
                    : 0;
                return (
                  <div key={cat.category} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        {cat.category}
                      </span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {formatInrFromPaise(cat.amountPaise)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </section>

      {/* Your Groups Visual Bento Cards */}
      <section aria-labelledby="dashboard-groups-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="dashboard-groups-heading"
            className="text-sm font-semibold text-foreground"
          >
            Your Groups
          </h2>
          <Link
            href="/groups"
            className="text-xs font-medium text-accent hover:underline"
          >
            Manage all groups →
          </Link>
        </div>

        {groupCards.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No groups created yet"
            description="Create a group for your roommates, trip, or friends to start splitting bills."
            action={
              <Link href="/groups">
                <Button size="sm">Create Group</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {groupCards.map(
              ({ group, ledger, personalNetPaise, latestExpense }) => {
                const visual = getGroupVisual(group.category);
                const Icon = visual.icon;
                return (
                  <Link
                    key={group.id}
                    href={`/groups?group=${group.id}`}
                    className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-[18px]"
                  >
                    <Card className="relative h-full overflow-hidden transition-all duration-150 group-hover:border-border-strong group-hover:-translate-y-0.5">
                      <div
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b",
                          visual.coverGradientClass
                        )}
                      />
                      <CardContent className="relative flex h-full flex-col justify-between p-5">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div
                              className={cn(
                                "inline-flex h-9 w-9 items-center justify-center rounded-xl border",
                                visual.badgeClass
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                          </div>

                          <h3 className="mt-3.5 text-base font-semibold text-foreground">
                            {group.name}
                          </h3>

                          <div className="mt-2.5 flex items-center justify-between">
                            <AvatarStack
                              names={group.members.map((m) => m.name)}
                            />
                            <span className="text-[11px] text-muted-foreground">
                              {group.expenses.length} bill
                              {group.expenses.length === 1 ? "" : "s"}
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 space-y-2 border-t border-border pt-3.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">
                              Group total
                            </span>
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                              {formatInrFromPaise(ledger.totalSpentPaise)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-muted-foreground">
                              Your balance
                            </span>
                            <span
                              className={cn(
                                "font-mono font-semibold tabular-nums",
                                personalNetPaise === null &&
                                  "text-muted-foreground",
                                personalNetPaise !== null &&
                                  personalNetPaise > 0 &&
                                  "text-positive",
                                personalNetPaise !== null &&
                                  personalNetPaise < 0 &&
                                  "text-negative",
                                personalNetPaise === 0 && "text-muted-foreground"
                              )}
                            >
                              {personalNetPaise === null
                                ? "Not a member"
                                : personalNetPaise === 0
                                ? "Settled"
                                : formatInrFromPaise(personalNetPaise, true)}
                            </span>
                          </div>
                          {latestExpense && (
                            <p className="truncate text-[11px] text-muted-foreground">
                              Latest: {latestExpense.title}
                            </p>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                );
              }
            )}
          </div>
        )}
      </section>

      {/* Recent Activity & Pending Settlements Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Recent Activity Feed */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Recent Activity</CardTitle>
              <Link
                href="/activity"
                className="text-xs font-medium text-accent hover:underline"
              >
                Full log →
              </Link>
            </div>
          </CardHeader>
          <CardContent className="divide-y divide-border pt-2">
            {recentFeed.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No expenses recorded yet.
              </p>
            ) : (
              recentFeed.map(
                ({
                  groupId,
                  groupName,
                  expense,
                  payerLabel,
                  personalSharePaise,
                }) => (
                  <Link
                    key={expense.id}
                    href={`/groups?group=${groupId}`}
                    className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-surface-elevated/40 rounded-lg px-2 -mx-2"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                        <ReceiptText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {expense.title}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {groupName} · Paid by {payerLabel} · {expense.dateIso}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-semibold text-foreground tabular-nums">
                        {formatInrFromPaise(expense.totalPaise)}
                      </p>
                      {personalSharePaise !== null && (
                        <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          Your share: {formatInrFromPaise(personalSharePaise)}
                        </p>
                      )}
                    </div>
                  </Link>
                )
              )
            )}
          </CardContent>
        </Card>

        {/* Pending Settlements Card */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Pending Settlements</CardTitle>
              <Link
                href="/settlements"
                className="text-xs font-medium text-accent hover:underline"
              >
                Manage →
              </Link>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {pendingTransfers.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="All settled up"
                description="There are no outstanding transfers across any of your groups."
              />
            ) : (
              <div className="space-y-2.5">
                {pendingTransfers
                  .slice(0, 5)
                  .map(({ groupId, groupName, transfer }) => (
                    <div
                      key={`${groupId}-${transfer.fromId}-${transfer.toId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <MemberAvatar name={transfer.fromName} size="xs" />
                        <ArrowRight className="h-3 w-3 shrink-0 text-accent" />
                        <MemberAvatar name={transfer.toName} size="xs" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-foreground">
                            {transfer.fromName} → {transfer.toName}
                          </p>
                          <p className="truncate text-[10px] text-muted-foreground">
                            {groupName}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-positive tabular-nums">
                          {formatInrFromPaise(transfer.amountPaise)}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            handleQuickSettle(
                              groupId,
                              groupName,
                              transfer.fromId,
                              transfer.fromName,
                              transfer.toId,
                              transfer.toName,
                              transfer.amountPaise
                            )
                          }
                          className="h-7 px-2.5 text-[11px]"
                        >
                          Settle
                        </Button>
                      </div>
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
