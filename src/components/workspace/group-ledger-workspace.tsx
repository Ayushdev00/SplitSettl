"use client";

import * as React from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  CheckCircle2,
  FolderPlus,
  History,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  ReceiptText,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  computeCategoryBreakdown,
  computeMemberChartSeries,
} from "@/lib/budget-analytics";
import {
  cloneRecurringExpense,
  computeGroupLedger,
  removeMemberFromGroup,
  type ExpenseGroup,
  type GroupCategory,
  type GroupExpense,
  type GroupMember,
  type SplitMethod,
} from "@/lib/group-ledger";
import { getGroupVisual } from "@/lib/group-visuals";
import {
  appendActivityLog,
  useLocalActivity,
} from "@/lib/local-activity-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import { findPersonaMemberId } from "@/lib/personal-metrics";
import { formatWhatsAppGroupSummary } from "@/lib/share-helpers";
import { cn, formatInrFromPaise, useTodayIso } from "@/lib/utils";
import { AvatarStack, MemberAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { useExpenseDrawer } from "@/components/workspace/expense-drawer-context";

type GroupTab = "expenses" | "balances" | "members" | "analytics" | "activity";

const CATEGORY_OPTIONS: { value: GroupCategory; label: string }[] = [
  { value: "friends", label: "Friends" },
  { value: "trip", label: "Travel & Trip" },
  { value: "roommates", label: "Roommates" },
  { value: "college", label: "College" },
  { value: "couple", label: "Couple" },
  { value: "family", label: "Family" },
  { value: "custom", label: "Custom" },
];

let fallbackIdSeq = 1;
function createLocalId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${fallbackIdSeq++}`;
}

interface GroupLedgerWorkspaceProps {
  initialGroupId?: string;
}

/**
 * Dedicated Group Workspace featuring a crisp group header, 5-tab navigation
 * (Expenses, Balances, Members, Analytics, Activity), confirmation dialogs,
 * and slide-out Add/Edit Expense drawer integration.
 */
export function GroupLedgerWorkspace({
  initialGroupId,
}: GroupLedgerWorkspaceProps) {
  const { groups, updateGroups, resetToPresets } = useLocalGroups();
  const { entries } = useLocalActivity();
  const { profile } = useLocalProfile();
  const { openAddExpense, openEditExpense } = useExpenseDrawer();
  const { showToast } = useToast();
  const todayIso = useTodayIso();

  const [selectedGroupId, setSelectedGroupId] = React.useState<string>(
    initialGroupId ?? groups[0]?.id ?? ""
  );
  const activeGroup =
    groups.find((g) => g.id === selectedGroupId) ?? groups[0];

  const [activeTab, setActiveTab] = React.useState<GroupTab>("expenses");
  const [settingsOpen, setSettingsOpen] = React.useState(false);

  // New group modal
  const [showNewGroupModal, setShowNewGroupModal] = React.useState(false);
  const [newGroupName, setNewGroupName] = React.useState("");
  const [newGroupCategory, setNewGroupCategory] =
    React.useState<GroupCategory>("friends");
  const [newGroupMembers, setNewGroupMembers] = React.useState<string[]>([
    profile.displayName || "Aarav",
    "Rahul",
    "Aman",
  ]);
  const [newGroupMemberInput, setNewGroupMemberInput] = React.useState("");

  // Expenses search & filter
  const [expenseSearch, setExpenseSearch] = React.useState("");
  const [splitFilter, setSplitFilter] = React.useState<"all" | SplitMethod>(
    "all"
  );

  // Add member input (Members tab)
  const [addMemberName, setAddMemberName] = React.useState("");

  // Confirmations
  const [confirmDeleteGroup, setConfirmDeleteGroup] = React.useState(false);
  const [confirmDeleteExpense, setConfirmDeleteExpense] =
    React.useState<GroupExpense | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] =
    React.useState<GroupMember | null>(null);

  const ledger = React.useMemo(
    () => (activeGroup ? computeGroupLedger(activeGroup) : null),
    [activeGroup]
  );

  const filteredExpenses = React.useMemo(() => {
    if (!activeGroup) return [];
    const q = expenseSearch.trim().toLowerCase();
    return activeGroup.expenses.filter((exp) => {
      if (splitFilter !== "all" && exp.splitMethod !== splitFilter) {
        return false;
      }
      if (!q) return true;
      return (
        exp.title.toLowerCase().includes(q) ||
        exp.category.toLowerCase().includes(q)
      );
    });
  }, [activeGroup, expenseSearch, splitFilter]);

  const groupActivity = React.useMemo(() => {
    if (!activeGroup) return [];
    return entries.filter((e) => e.groupId === activeGroup.id);
  }, [entries, activeGroup]);

  const categoryChartData = React.useMemo(
    () => (activeGroup ? computeCategoryBreakdown([activeGroup]) : []),
    [activeGroup]
  );

  const memberChartData = React.useMemo(
    () => (activeGroup ? computeMemberChartSeries(activeGroup) : []),
    [activeGroup]
  );

  if (!activeGroup || !ledger) {
    return (
      <EmptyState
        icon={Users}
        title="No groups yet"
        description="Create your first group to start logging expenses and simplifying balances."
        action={
          <Button onClick={() => setShowNewGroupModal(true)}>
            <FolderPlus className="h-4 w-4" />
            New Group
          </Button>
        }
      />
    );
  }

  const visual = getGroupVisual(activeGroup.category);
  const GroupIcon = visual.icon;

  const myId = findPersonaMemberId(activeGroup, profile.displayName);
  const mySummary = myId
    ? ledger.memberSummaries.find((m) => m.memberId === myId)
    : undefined;

  const memberNameMap = new Map(
    activeGroup.members.map((m, idx) => [
      m.id,
      m.name.trim() || `Member ${idx + 1}`,
    ])
  );

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedNames = newGroupMembers.map((n) => n.trim()).filter(Boolean);
    if (cleanedNames.length < 2) return;

    const members: GroupMember[] = cleanedNames.map((name, idx) => ({
      id: createLocalId(`m${idx}`),
      name,
    }));

    const created: ExpenseGroup = {
      id: createLocalId("grp"),
      name: newGroupName.trim() || "New Group",
      category: newGroupCategory,
      members,
      expenses: [],
      settlements: [],
      isDemoPreset: false,
    };

    updateGroups((prev) => [created, ...prev]);
    appendActivityLog({
      type: "group_created",
      groupId: created.id,
      groupName: created.name,
      summary: `Created group "${created.name}" with ${members.length} members`,
    });
    setSelectedGroupId(created.id);
    setActiveTab("expenses");
    setShowNewGroupModal(false);
    setNewGroupName("");
    setNewGroupMembers([profile.displayName || "Aarav", "Rahul"]);
    setNewGroupMemberInput("");
    showToast(`Created group "${created.name}"`);
  };

  const handleAddDraftGroupMember = () => {
    const trimmed = newGroupMemberInput.trim();
    if (!trimmed) return;
    setNewGroupMembers((prev) => [...prev, trimmed]);
    setNewGroupMemberInput("");
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = addMemberName.trim();
    const label = trimmed || `Member ${activeGroup.members.length + 1}`;
    const nextMember: GroupMember = {
      id: createLocalId("mem"),
      name: label,
    };
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : { ...g, members: [...g.members, nextMember] }
      )
    );
    appendActivityLog({
      type: "member_added",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `Added ${label} to ${activeGroup.name}`,
    });
    setAddMemberName("");
    showToast(`Added ${label} to ${activeGroup.name}`);
  };

  const handleRenameMember = (memberId: string, nextName: string) => {
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : {
              ...g,
              members: g.members.map((m) =>
                m.id === memberId ? { ...m, name: nextName } : m
              ),
            }
      )
    );
  };

  const handleConfirmRemoveMember = () => {
    if (!confirmRemoveMember || activeGroup.members.length <= 2) return;
    const target = confirmRemoveMember;
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id ? g : removeMemberFromGroup(g, target.id)
      )
    );
    appendActivityLog({
      type: "member_removed",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `Removed ${target.name} from ${activeGroup.name}`,
    });
    setConfirmRemoveMember(null);
    showToast(`Removed ${target.name}`);
  };

  const handleConfirmDeleteExpense = () => {
    if (!confirmDeleteExpense) return;
    const target = confirmDeleteExpense;
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : {
              ...g,
              expenses: g.expenses.filter((e) => e.id !== target.id),
            }
      )
    );
    appendActivityLog({
      type: "expense_deleted",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `Deleted "${target.title}"`,
      amountPaise: target.totalPaise,
    });
    setConfirmDeleteExpense(null);
    showToast(`Deleted "${target.title}"`);
  };

  const handleConfirmDeleteGroup = () => {
    if (groups.length <= 1) return;
    const deleted = activeGroup;
    const remaining = groups.filter((g) => g.id !== deleted.id);
    updateGroups(() => remaining);
    appendActivityLog({
      type: "group_deleted",
      groupId: deleted.id,
      groupName: deleted.name,
      summary: `Deleted group "${deleted.name}"`,
    });
    if (remaining[0]) setSelectedGroupId(remaining[0].id);
    setConfirmDeleteGroup(false);
    setSettingsOpen(false);
    showToast(`Deleted "${deleted.name}"`);
  };

  const handleRepeatExpense = (exp: GroupExpense) => {
    const cloned = cloneRecurringExpense(
      exp,
      createLocalId("exp"),
      todayIso
    );
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : { ...g, expenses: [cloned, ...g.expenses] }
      )
    );
    appendActivityLog({
      type: "expense_added",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `Repeated recurring bill "${cloned.title}"`,
      amountPaise: cloned.totalPaise,
    });
    showToast(`Logged next occurrence of "${cloned.title}"`);
  };

  const handleMarkSettled = (
    fromId: string,
    fromName: string,
    toId: string,
    toName: string,
    amountPaise: number
  ) => {
    updateGroups((prev) =>
      prev.map((g) =>
        g.id !== activeGroup.id
          ? g
          : {
              ...g,
              settlements: [
                {
                  id: createLocalId("stl"),
                  fromId,
                  toId,
                  amountPaise,
                  dateIso: todayIso,
                  note: "Group settle",
                },
                ...g.settlements,
              ],
            }
      )
    );
    appendActivityLog({
      type: "settlement_recorded",
      groupId: activeGroup.id,
      groupName: activeGroup.name,
      summary: `${fromName} settled payment to ${toName}`,
      amountPaise,
    });
    showToast(`Settled ${formatInrFromPaise(amountPaise)} (${fromName} → ${toName})`);
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(
        formatWhatsAppGroupSummary(activeGroup)
      );
      showToast("Copied WhatsApp summary to clipboard");
    } catch {
      showToast("Could not copy to clipboard", "error");
    }
    setSettingsOpen(false);
  };

  const handleCopyInviteLink = async () => {
    if (!activeGroup.shareCode) {
      showToast(
        "Sign in with a cloud account to generate a live multi-device invite link",
        "error"
      );
      return;
    }
    const inviteUrl = `${window.location.origin}/join/${activeGroup.shareCode}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      showToast(`Invite link copied (${activeGroup.shareCode})`);
    } catch {
      showToast(`Share code: ${activeGroup.shareCode}`);
    }
    setSettingsOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Group Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {groups.map((grp) => {
          const active = grp.id === activeGroup.id;
          const gVisual = getGroupVisual(grp.category);
          const GIcon = gVisual.icon;
          return (
            <button
              key={grp.id}
              type="button"
              onClick={() => {
                setSelectedGroupId(grp.id);
                setSettingsOpen(false);
              }}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-accent bg-accent-muted text-foreground"
                  : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
              )}
            >
              <GIcon
                className={cn(
                  "h-3.5 w-3.5",
                  active ? "text-accent" : "text-muted-foreground"
                )}
              />
              <span>{grp.name}</span>
            </button>
          );
        })}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowNewGroupModal(true)}
          className="shrink-0 rounded-full"
        >
          <FolderPlus className="h-3.5 w-3.5 text-accent" />
          New Group
        </Button>
      </div>

      {/* Dedicated Group Header */}
      <Card className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b",
            visual.coverGradientClass
          )}
        />
        <CardContent className="relative flex flex-col justify-between gap-5 p-6 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <div
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border",
                visual.badgeClass
              )}
            >
              <GroupIcon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  {activeGroup.name}
                </h2>
                <Badge variant="default">{visual.label}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <AvatarStack names={activeGroup.members.map((m) => m.name)} />
                <span className="text-xs text-muted-foreground">
                  {activeGroup.members.length} members ·{" "}
                  {activeGroup.expenses.length} expenses
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 lg:gap-6">
            <div>
              <span className="block text-[11px] text-muted-foreground">
                Total Spend
              </span>
              <span className="font-mono text-lg font-semibold text-foreground tabular-nums">
                {formatInrFromPaise(ledger.totalSpentPaise)}
              </span>
            </div>

            {mySummary && (
              <div className="border-l border-border pl-4">
                <span className="block text-[11px] text-muted-foreground">
                  Your Balance
                </span>
                <span
                  className={cn(
                    "font-mono text-lg font-semibold tabular-nums",
                    mySummary.netPaise > 0 && "text-positive",
                    mySummary.netPaise < 0 && "text-negative",
                    mySummary.netPaise === 0 && "text-muted-foreground"
                  )}
                >
                  {mySummary.netPaise === 0
                    ? "Settled"
                    : formatInrFromPaise(mySummary.netPaise, true)}
                </span>
              </div>
            )}

            <div className="relative flex items-center gap-2">
              {activeGroup.shareCode && (
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={handleCopyInviteLink}
                  title="Copy live invite link for friends on other phones"
                >
                  <Link2 className="h-3.5 w-3.5 text-accent" />
                  <span className="hidden sm:inline">Invite Link</span>
                </Button>
              )}

              <Button
                type="button"
                size="md"
                onClick={() => openAddExpense(activeGroup.id)}
              >
                <Plus className="h-4 w-4" />
                Add Expense
              </Button>

              <button
                type="button"
                aria-label="Group settings"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen((prev) => !prev)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-border bg-background text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {settingsOpen && (
                <div className="absolute right-0 top-12 z-30 w-52 overflow-hidden rounded-2xl border border-border bg-surface p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-surface-elevated cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5 text-accent" />
                    {activeGroup.shareCode
                      ? `Copy Invite Link (${activeGroup.shareCode})`
                      : "Invite Link (Sign in required)"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-surface-elevated cursor-pointer"
                  >
                    <Share2 className="h-3.5 w-3.5 text-accent" />
                    Copy WhatsApp Summary
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetToPresets();
                      setSelectedGroupId("");
                      setSettingsOpen(false);
                      showToast("Reset to sample groups");
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-surface-elevated cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" />
                    Reset Demo Data
                  </button>
                  {groups.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        setConfirmDeleteGroup(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-negative hover:bg-negative/10 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Group
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Group Tabs */}
      <div
        role="tablist"
        aria-label="Group workspace sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-border"
      >
        {(
          [
            { id: "expenses", label: `Expenses (${activeGroup.expenses.length})` },
            {
              id: "balances",
              label: `Balances (${ledger.suggestedTransfers.length})`,
            },
            { id: "members", label: `Members (${activeGroup.members.length})` },
            { id: "analytics", label: "Analytics" },
            { id: "activity", label: "Activity" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "relative shrink-0 px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer sm:text-sm",
              activeTab === tab.id
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
            {activeTab === tab.id && (
              <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
            )}
          </button>
        ))}
      </div>

      {/* Tab 1: Expenses */}
      {activeTab === "expenses" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={expenseSearch}
                onChange={(e) => setExpenseSearch(e.target.value)}
                placeholder="Filter expenses..."
                aria-label="Search group expenses"
                className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-3 text-xs text-foreground focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(["all", "equal", "exact", "percentage", "shares"] as const).map(
                (f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSplitFilter(f)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer",
                      splitFilter === f
                        ? "border-accent bg-accent-muted text-foreground"
                        : "border-border bg-surface text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {f}
                  </button>
                )
              )}
            </div>
          </div>

          {filteredExpenses.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title={
                activeGroup.expenses.length === 0
                  ? "No expenses logged yet"
                  : "No matching expenses"
              }
              description={
                activeGroup.expenses.length === 0
                  ? `Add the first bill to ${activeGroup.name} to start tracking shares.`
                  : "Try clearing your search or split filter."
              }
              action={
                activeGroup.expenses.length === 0 ? (
                  <Button
                    size="sm"
                    onClick={() => openAddExpense(activeGroup.id)}
                  >
                    <Plus className="h-4 w-4" />
                    Add Expense
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setExpenseSearch("");
                      setSplitFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
            />
          ) : (
            <Card>
              <CardContent className="divide-y divide-border p-0 sm:p-0">
                {filteredExpenses.map((exp) => {
                  const payerText = exp.payers
                    .map(
                      (p) =>
                        `${memberNameMap.get(p.memberId) ?? "Member"} ${formatInrFromPaise(p.paidPaise)}`
                    )
                    .join(" + ");
                  const myShare = myId
                    ? exp.splits.find((s) => s.memberId === myId)?.owedPaise ??
                      null
                    : null;

                  return (
                    <div
                      key={exp.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface-elevated/35"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-accent">
                          <ReceiptText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {exp.title}
                            </span>
                            <Badge variant="default">{exp.splitMethod}</Badge>
                            {exp.recurrence && exp.recurrence !== "none" && (
                              <Badge variant="accent" className="capitalize">
                                <Repeat className="h-2.5 w-2.5" />
                                {exp.recurrence}
                              </Badge>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Paid by {payerText} · {exp.splits.length} split ·{" "}
                            {exp.dateIso}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right">
                          <p className="font-mono text-sm font-semibold text-foreground tabular-nums">
                            {formatInrFromPaise(exp.totalPaise)}
                          </p>
                          {myShare !== null && (
                            <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              Your share: {formatInrFromPaise(myShare)}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          {exp.recurrence && exp.recurrence !== "none" && (
                            <button
                              type="button"
                              onClick={() => handleRepeatExpense(exp)}
                              title="Log next occurrence"
                              aria-label={`Repeat ${exp.title}`}
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-elevated hover:text-accent cursor-pointer"
                            >
                              <Repeat className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditExpense(activeGroup.id, exp)}
                            title={`Edit ${exp.title}`}
                            aria-label={`Edit ${exp.title}`}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-elevated hover:text-foreground cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExpense(exp)}
                            title={`Delete ${exp.title}`}
                            aria-label={`Delete ${exp.title}`}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-elevated hover:text-negative cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Tab 2: Balances */}
      {activeTab === "balances" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader className="border-b border-border pb-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Member Net Positions</CardTitle>
                {ledger.netZeroCheck && (
                  <Badge variant="accent">
                    <CheckCircle2 className="h-3 w-3" />
                    Net Zero Verified
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-4">
              {ledger.memberSummaries.map((m) => (
                <div
                  key={m.memberId}
                  className="flex items-center justify-between rounded-xl border border-border bg-background px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar name={m.name} size="sm" />
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {m.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Paid {formatInrFromPaise(m.totalPaidPaise)} · Share{" "}
                        {formatInrFromPaise(m.totalOwedPaise)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "font-mono text-sm font-semibold tabular-nums",
                      m.netPaise > 0 && "text-positive",
                      m.netPaise < 0 && "text-negative",
                      m.netPaise === 0 && "text-muted-foreground"
                    )}
                  >
                    {m.netPaise === 0
                      ? "Settled"
                      : formatInrFromPaise(m.netPaise, true)}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border pb-4">
              <CardTitle className="text-base">
                Simplified Settlements ({ledger.suggestedTransfers.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {ledger.suggestedTransfers.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="All balances settled"
                  description="Everyone in this group is even."
                />
              ) : (
                <div className="space-y-2.5">
                  {ledger.suggestedTransfers.map((t) => (
                    <div
                      key={`${t.fromId}-${t.toId}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
                    >
                      <div className="flex items-center gap-2">
                        <MemberAvatar name={t.fromName} size="xs" />
                        <span className="text-sm font-medium text-foreground">
                          {t.fromName}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-accent" />
                        <MemberAvatar name={t.toName} size="xs" />
                        <span className="text-sm font-medium text-foreground">
                          {t.toName}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-sm font-semibold text-positive tabular-nums">
                          {formatInrFromPaise(t.amountPaise)}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleMarkSettled(
                              t.fromId,
                              t.fromName,
                              t.toId,
                              t.toName,
                              t.amountPaise
                            )
                          }
                        >
                          Mark settled
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 3: Dedicated Member Management */}
      {activeTab === "members" && (
        <Card>
          <CardHeader className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
            <div>
              <CardTitle className="text-base">
                People in {activeGroup.name}
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Add new people, rename inline, or safely remove members.
              </p>
            </div>
            <form onSubmit={handleAddMember} className="flex gap-2">
              <input
                type="text"
                value={addMemberName}
                onChange={(e) => setAddMemberName(e.target.value)}
                placeholder="Add person name..."
                aria-label="Add person to group"
                maxLength={32}
                className="h-9 rounded-[10px] border border-border bg-background px-3 text-xs text-foreground focus:border-accent focus:outline-none"
              />
              <Button type="submit" size="sm">
                <UserPlus className="h-3.5 w-3.5" />
                Add
              </Button>
            </form>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 lg:grid-cols-3">
            {activeGroup.members.map((m, idx) => {
              const canRemove = activeGroup.members.length > 2;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <MemberAvatar name={m.name} size="sm" />
                    <input
                      type="text"
                      value={m.name}
                      onChange={(e) => handleRenameMember(m.id, e.target.value)}
                      aria-label={`Rename member ${idx + 1}`}
                      maxLength={32}
                      className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-medium text-foreground hover:border-border focus:border-accent focus:bg-surface focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!canRemove}
                    onClick={() => setConfirmRemoveMember(m)}
                    aria-label={`Remove ${m.name}`}
                    className="rounded-lg p-1 text-muted-foreground hover:bg-surface-elevated hover:text-negative disabled:pointer-events-none disabled:opacity-30 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Tab 4: Group Analytics */}
      {activeTab === "analytics" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="text-base">
                Member Paid vs. Fair Share (₹)
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              {memberChartData.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  No data available.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={memberChartData}>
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

          <Card>
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="text-base">Category Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
              {categoryChartData.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  Add expenses to see category totals.
                </p>
              ) : (
                categoryChartData.map((cat) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-medium text-foreground">
                      {cat.category}
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {formatInrFromPaise(cat.amountPaise)}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 5: Group Activity */}
      {activeTab === "activity" && (
        <Card>
          <CardHeader className="border-b border-border pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-accent" />
              Group Activity Log
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {groupActivity.length === 0 ? (
              <EmptyState
                icon={History}
                title="No activity recorded for this group yet"
                description="Edits, new expenses, member changes, and settlements in this group will appear here."
              />
            ) : (
              <div className="divide-y divide-border">
                {groupActivity.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {entry.summary}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(entry.timestampIso).toLocaleString("en-IN")}
                      </p>
                    </div>
                    {entry.amountPaise !== undefined && (
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {formatInrFromPaise(entry.amountPaise)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* New Group Modal Dialog */}
      {showNewGroupModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-group-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setShowNewGroupModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2
                id="new-group-modal-title"
                className="text-base font-semibold text-foreground"
              >
                Create a new group
              </h2>
              <button
                type="button"
                onClick={() => setShowNewGroupModal(false)}
                aria-label="Close new group dialog"
                className="rounded-lg p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="new-group-name"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Group name
                  </label>
                  <input
                    id="new-group-name"
                    type="text"
                    required
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="e.g. Goa Trip 2026"
                    maxLength={40}
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-group-category"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Category
                  </label>
                  <select
                    id="new-group-category"
                    value={newGroupCategory}
                    onChange={(e) =>
                      setNewGroupCategory(e.target.value as GroupCategory)
                    }
                    className="h-10 w-full rounded-[10px] border border-border bg-background px-3 text-sm text-foreground focus:border-accent focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Members (minimum 2)
                </span>
                <div className="flex flex-wrap gap-2">
                  {newGroupMembers.map((name, idx) => (
                    <div
                      key={`draft-mem-${idx}`}
                      className="flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1"
                    >
                      <input
                        type="text"
                        value={name}
                        onChange={(e) =>
                          setNewGroupMembers((prev) =>
                            prev.map((item, i) =>
                              i === idx ? e.target.value : item
                            )
                          )
                        }
                        aria-label={`New group member ${idx + 1}`}
                        className="w-24 bg-transparent text-xs font-medium text-foreground focus:outline-none"
                      />
                      {newGroupMembers.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNewGroupMembers((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="text-muted-foreground hover:text-negative cursor-pointer"
                          aria-label={`Remove draft member ${idx + 1}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={newGroupMemberInput}
                    onChange={(e) => setNewGroupMemberInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddDraftGroupMember();
                      }
                    }}
                    placeholder="Add another person..."
                    className="h-9 flex-1 rounded-[10px] border border-border bg-background px-3 text-xs text-foreground focus:border-accent focus:outline-none"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleAddDraftGroupMember}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowNewGroupModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit">Create Group</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={confirmDeleteGroup}
        title={`Delete "${activeGroup.name}"?`}
        description="This permanently deletes this group and all of its local expenses and settlement records."
        confirmLabel="Delete Group"
        onConfirm={handleConfirmDeleteGroup}
        onCancel={() => setConfirmDeleteGroup(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteExpense)}
        title={`Delete "${confirmDeleteExpense?.title ?? ""}"?`}
        description="Removing this expense will immediately recalculate member net balances across the group."
        confirmLabel="Delete Expense"
        onConfirm={handleConfirmDeleteExpense}
        onCancel={() => setConfirmDeleteExpense(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmRemoveMember)}
        title={`Remove ${confirmRemoveMember?.name ?? ""} from ${activeGroup.name}?`}
        description="Any remaining group expenses will be automatically rebalanced across remaining members."
        confirmLabel="Remove Member"
        onConfirm={handleConfirmRemoveMember}
        onCancel={() => setConfirmRemoveMember(null)}
      />
    </div>
  );
}
