"use client";

import * as React from "react";
import type { GroupBudgetConfig } from "@/lib/budget-analytics";
import { isCloudSessionActive, queueWorkspaceSync } from "@/lib/cloud-sync";
import { getScopedStorageKey } from "@/lib/local-auth-store";
import { createLocalJsonStore } from "@/lib/local-store-factory";

const budgetsStore = createLocalJsonStore<Record<string, GroupBudgetConfig>>(
  () => getScopedStorageKey("budgets", "splitsmart.localBudgets.v1"),
  {},
  (value): value is Record<string, GroupBudgetConfig> =>
    typeof value === "object" && value !== null && !Array.isArray(value)
);

export function hydrateBudgetsFromCloud(next: Record<string, GroupBudgetConfig>) {
  budgetsStore.write(next);
}

export function replaceAllLocalBudgets(
  next: Record<string, GroupBudgetConfig>
) {
  budgetsStore.write(next);
  if (isCloudSessionActive()) {
    const upsertBudgets = Object.values(next);
    if (upsertBudgets.length > 0) {
      queueWorkspaceSync({ upsertBudgets });
    }
  }
}

export function readAllLocalBudgets(): Record<string, GroupBudgetConfig> {
  return budgetsStore.read();
}

/**
 * Persistent account-scoped store for group budget limits and date periods with Neon Postgres sync.
 */
export function useLocalBudgets() {
  const budgetsByGroup = budgetsStore.useStore();

  const setGroupBudget = React.useCallback(
    (groupId: string, config: GroupBudgetConfig) => {
      budgetsStore.update((prev) => ({
        ...prev,
        [groupId]: config,
      }));
      if (isCloudSessionActive()) {
        queueWorkspaceSync({ upsertBudgets: [config] });
      }
    },
    []
  );

  return {
    budgetsByGroup,
    setGroupBudget,
  };
}
