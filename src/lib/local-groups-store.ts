"use client";

import * as React from "react";
import { isCloudSessionActive, queueWorkspaceSync } from "@/lib/cloud-sync";
import { DEFAULT_DEMO_GROUPS, type ExpenseGroup } from "@/lib/group-ledger";
import { getScopedStorageKey } from "@/lib/local-auth-store";
import { createLocalJsonStore } from "@/lib/local-store-factory";

const groupsStore = createLocalJsonStore<ExpenseGroup[]>(
  () => getScopedStorageKey("groups", "splitsmart.localGroups.v1"),
  DEFAULT_DEMO_GROUPS,
  (value): value is ExpenseGroup[] => Array.isArray(value) && value.length > 0
);

/**
 * Hydrates groups from Neon Postgres without echoing back a sync request.
 */
export function hydrateGroupsFromCloud(next: ExpenseGroup[]) {
  if (next.length > 0) {
    groupsStore.write(next);
  }
}

export function replaceAllLocalGroups(next: ExpenseGroup[]) {
  const prev = groupsStore.read();
  groupsStore.write(next);
  if (isCloudSessionActive()) {
    const prevIds = new Set(prev.map((g) => g.id));
    const nextIds = new Set(next.map((g) => g.id));
    const deleteGroupIds = [...prevIds].filter((id) => !nextIds.has(id));
    queueWorkspaceSync({ upsertGroups: next, deleteGroupIds });
  }
}

export function readAllLocalGroups(): ExpenseGroup[] {
  return groupsStore.read();
}

/**
 * React hook backed by useSyncExternalStore and account-scoped storage + automatic Neon Postgres sync.
 */
export function useLocalGroups() {
  const groups = groupsStore.useStore();

  const updateGroups = React.useCallback(
    (updater: (prev: ExpenseGroup[]) => ExpenseGroup[]) => {
      const prev = groupsStore.read();
      const next = updater(prev);
      groupsStore.write(next);

      if (isCloudSessionActive()) {
        const prevById = new Map(prev.map((g) => [g.id, g]));
        const nextById = new Map(next.map((g) => [g.id, g]));

        const upsertGroups = next.filter((g) => {
          const old = prevById.get(g.id);
          return !old || JSON.stringify(old) !== JSON.stringify(g);
        });
        const deleteGroupIds = prev
          .filter((g) => !nextById.has(g.id))
          .map((g) => g.id);

        if (upsertGroups.length > 0 || deleteGroupIds.length > 0) {
          queueWorkspaceSync({ upsertGroups, deleteGroupIds });
        }
      }
    },
    []
  );

  const resetToPresets = React.useCallback(() => {
    const prev = groupsStore.read();
    groupsStore.reset();
    if (isCloudSessionActive()) {
      const next = groupsStore.read();
      const nextIds = new Set(next.map((g) => g.id));
      const deleteGroupIds = prev
        .filter((g) => !nextIds.has(g.id))
        .map((g) => g.id);
      queueWorkspaceSync({ upsertGroups: next, deleteGroupIds });
    }
  }, []);

  return {
    groups,
    updateGroups,
    resetToPresets,
  };
}
