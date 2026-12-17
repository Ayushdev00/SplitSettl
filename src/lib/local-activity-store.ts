"use client";

import * as React from "react";
import { isCloudSessionActive, queueWorkspaceSync } from "@/lib/cloud-sync";
import { getScopedStorageKey } from "@/lib/local-auth-store";
import { createLocalJsonStore } from "@/lib/local-store-factory";

export type ActivityEventType =
  | "group_created"
  | "group_deleted"
  | "member_added"
  | "member_removed"
  | "expense_added"
  | "expense_edited"
  | "expense_deleted"
  | "settlement_recorded"
  | "settlement_removed"
  | "budget_updated";

export interface ActivityLogEntry {
  id: string;
  timestampIso: string;
  type: ActivityEventType;
  groupId: string;
  groupName: string;
  summary: string;
  amountPaise?: number;
}

const MAX_LOG_ENTRIES = 250;

const activityStore = createLocalJsonStore<ActivityLogEntry[]>(
  () => getScopedStorageKey("activity", "splitsmart.localActivity.v1"),
  [],
  (value): value is ActivityLogEntry[] => Array.isArray(value)
);

export function hydrateActivityFromCloud(entries: ActivityLogEntry[]) {
  activityStore.write(entries.slice(0, MAX_LOG_ENTRIES));
}

/**
 * Appends a persistent activity log entry (newest first, capped at 250 entries).
 */
export function appendActivityLog(
  entry: Omit<ActivityLogEntry, "id" | "timestampIso">
) {
  const id =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? `act-${crypto.randomUUID()}`
      : `act-${Date.now()}`;

  const fullEntry: ActivityLogEntry = {
    ...entry,
    id,
    timestampIso: new Date().toISOString(),
  };

  activityStore.update((prev) => [fullEntry, ...prev].slice(0, MAX_LOG_ENTRIES));
  if (isCloudSessionActive()) {
    queueWorkspaceSync({ appendActivities: [fullEntry] });
  }
}

export function replaceAllActivityLogs(entries: ActivityLogEntry[]) {
  const next = entries.slice(0, MAX_LOG_ENTRIES);
  activityStore.write(next);
  if (isCloudSessionActive() && next.length > 0) {
    queueWorkspaceSync({ appendActivities: next });
  }
}

export function readAllActivityLogs(): ActivityLogEntry[] {
  return activityStore.read();
}

/**
 * Hook providing reactive access to account-scoped activity history + Neon Postgres sync.
 */
export function useLocalActivity() {
  const entries = activityStore.useStore();

  const clearActivity = React.useCallback(() => {
    activityStore.write([]);
    if (isCloudSessionActive()) {
      queueWorkspaceSync({ clearActivity: true });
    }
  }, []);

  return {
    entries,
    clearActivity,
  };
}
