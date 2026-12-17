"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  Download,
  History,
  ReceiptText,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import {
  replaceAllActivityLogs,
  useLocalActivity,
  type ActivityEventType,
} from "@/lib/local-activity-store";
import {
  replaceAllLocalBudgets,
  useLocalBudgets,
} from "@/lib/local-budgets-store";
import {
  replaceAllLocalGroups,
  useLocalGroups,
} from "@/lib/local-groups-store";
import {
  buildWorkspaceBackup,
  parseWorkspaceBackup,
} from "@/lib/workspace-backup";
import { cn, formatInrFromPaise } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";

type FilterBucket = "all" | "expenses" | "settlements" | "groups";

function matchesBucket(type: ActivityEventType, bucket: FilterBucket): boolean {
  if (bucket === "all") return true;
  if (bucket === "expenses") {
    return (
      type === "expense_added" ||
      type === "expense_edited" ||
      type === "expense_deleted"
    );
  }
  if (bucket === "settlements") {
    return type === "settlement_recorded" || type === "settlement_removed";
  }
  return (
    type === "group_created" ||
    type === "group_deleted" ||
    type === "member_added" ||
    type === "member_removed" ||
    type === "budget_updated"
  );
}

function eventIcon(type: ActivityEventType) {
  if (
    type === "expense_added" ||
    type === "expense_edited" ||
    type === "expense_deleted"
  ) {
    return ReceiptText;
  }
  if (type === "settlement_recorded" || type === "settlement_removed") {
    return ArrowLeftRight;
  }
  return Users;
}

function formatReadableTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Activity History & Portable JSON Backup page with confirmation dialogs and polished empty states.
 */
export default function ActivityHistoryPage() {
  const { groups } = useLocalGroups();
  const { budgetsByGroup } = useLocalBudgets();
  const { entries, clearActivity } = useLocalActivity();
  const { showToast } = useToast();

  const [bucket, setBucket] = React.useState<FilterBucket>("all");
  const [groupFilter, setGroupFilter] = React.useState<string>("all");
  const [confirmClearOpen, setConfirmClearOpen] = React.useState(false);

  const filteredEntries = React.useMemo(() => {
    return entries.filter((entry) => {
      if (!matchesBucket(entry.type, bucket)) return false;
      if (groupFilter !== "all" && entry.groupId !== groupFilter) return false;
      return true;
    });
  }, [entries, bucket, groupFilter]);

  const handleDownloadBackup = () => {
    const payload = buildWorkspaceBackup({
      groups,
      budgetsByGroup,
      activity: entries,
      exportedAtIso: new Date().toISOString(),
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `splitsettl-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported backup (${groups.length} groups)`);
  };

  const handleRestoreBackup = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseWorkspaceBackup(text);
      if (!parsed.valid) {
        showToast(parsed.error, "error");
        return;
      }
      replaceAllLocalGroups(parsed.data.groups);
      replaceAllLocalBudgets(parsed.data.budgetsByGroup);
      replaceAllActivityLogs(parsed.data.activity);
      showToast(`Restored ${parsed.data.groups.length} group(s) from backup`);
    } catch {
      showToast("Failed to read backup file", "error");
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Activity History &amp; Backups
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every saved group, expense, edit, and settlement is recorded
            chronologically. Export or restore a JSON snapshot anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={handleDownloadBackup} size="sm">
            <Download className="h-3.5 w-3.5" />
            Save Backup (.json)
          </Button>

          <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:border-border-strong">
            <Upload className="h-3.5 w-3.5 text-accent" />
            <span>Restore Backup</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreBackup}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      <Card>
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <CardTitle className="text-base">
              Audit Timeline ({filteredEntries.length})
            </CardTitle>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                aria-label="Filter history by group"
                className="h-8 rounded-[10px] border border-border bg-background px-2.5 text-xs focus:border-accent focus:outline-none"
              >
                <option value="all">All groups</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>

              {entries.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmClearOpen(true)}
                  className="h-8 text-xs text-muted-foreground hover:text-negative"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear log
                </Button>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "expenses", label: "Expenses" },
                { id: "settlements", label: "Settlements" },
                { id: "groups", label: "Groups & Members" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBucket(tab.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                  bucket === tab.id
                    ? "border-accent bg-accent-muted text-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {filteredEntries.length === 0 ? (
            <EmptyState
              icon={History}
              title="No saved activity events"
              description="Create a group, log or edit an expense, or record a settlement to build your audit trail."
            />
          ) : (
            <div className="divide-y divide-border">
              {filteredEntries.map((entry) => {
                const Icon = eventIcon(entry.type);
                const isDeletion =
                  entry.type === "expense_deleted" ||
                  entry.type === "group_deleted" ||
                  entry.type === "member_removed" ||
                  entry.type === "settlement_removed";

                return (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 py-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background">
                        <Icon
                          className={cn(
                            "h-4 w-4",
                            isDeletion ? "text-negative" : "text-accent"
                          )}
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          {entry.summary}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant="default">{entry.groupName}</Badge>
                          <span>{formatReadableTimestamp(entry.timestampIso)}</span>
                        </div>
                      </div>
                    </div>

                    {entry.amountPaise !== undefined && (
                      <span
                        className={cn(
                          "shrink-0 font-mono text-sm font-semibold tabular-nums",
                          isDeletion ? "text-negative" : "text-foreground"
                        )}
                      >
                        {formatInrFromPaise(entry.amountPaise)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear activity history log?"
        description="This clears the chronological activity log entries from your browser. Your groups, expenses, and settlements remain intact."
        confirmLabel="Clear Log"
        onConfirm={() => {
          clearActivity();
          setConfirmClearOpen(false);
          showToast("Cleared activity log");
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
