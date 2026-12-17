"use client";

import * as React from "react";
import type { GroupBudgetConfig } from "@/lib/budget-analytics";
import type { ExpenseGroup } from "@/lib/group-ledger";
import type { ActivityLogEntry } from "@/lib/local-activity-store";
import type { LocalUserProfile } from "@/lib/local-profile-store";
import { neonAuthClient } from "@/lib/neon/auth-client";

export type CloudSyncState =
  | "guest"
  | "loading"
  | "synced"
  | "syncing"
  | "error";

export interface CloudUserSession {
  accountId: string;
  fullName: string;
  email: string;
  authMode: "cloud";
}

export interface CloudSnapshot {
  cloudAuthEnabled: boolean;
  checkedHealth: boolean;
  sessionChecked: boolean;
  cloudSession: CloudUserSession | null;
  syncState: CloudSyncState;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

export interface CloudWorkspacePayload {
  profile: LocalUserProfile;
  groups: ExpenseGroup[];
  budgetsByGroup: Record<string, GroupBudgetConfig>;
  activity: ActivityLogEntry[];
}

export interface PendingWorkspaceMutation {
  profile?: Partial<LocalUserProfile>;
  upsertGroups?: ExpenseGroup[];
  deleteGroupIds?: string[];
  upsertBudgets?: GroupBudgetConfig[];
  appendActivities?: ActivityLogEntry[];
  clearActivity?: boolean;
}

type Hydrator = (payload: CloudWorkspacePayload) => void;
type CloudStatusListener = () => void;

const STARTER_MODE_STORAGE_KEY = "splitsettl.neonStarterMode.v1";

let snapshot: CloudSnapshot = {
  cloudAuthEnabled: false,
  checkedHealth: false,
  sessionChecked: false,
  cloudSession: null,
  syncState: "guest",
  lastSyncedAt: null,
  errorMessage: null,
};

const listeners = new Set<CloudStatusListener>();
let workspaceHydrator: Hydrator | null = null;
let bootstrapPromise: Promise<void> | null = null;
let syncQueue: Promise<void> = Promise.resolve();
let activeMutationDepth = 0;

function emitStatusChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateSnapshot(patch: Partial<CloudSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  emitStatusChange();
}

export function registerCloudWorkspaceHydrator(fn: Hydrator) {
  workspaceHydrator = fn;
}

export function getCloudSnapshot(): CloudSnapshot {
  return snapshot;
}

export function isCloudSessionActive(): boolean {
  return Boolean(snapshot.cloudAuthEnabled && snapshot.cloudSession);
}

export function setPendingStarterMode(mode: "sample" | "clean") {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STARTER_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

function consumePendingStarterMode(): "sample" | "clean" {
  if (typeof window === "undefined") return "sample";
  try {
    const val = window.sessionStorage.getItem(STARTER_MODE_STORAGE_KEY);
    if (val === "clean" || val === "sample") {
      window.sessionStorage.removeItem(STARTER_MODE_STORAGE_KEY);
      return val;
    }
  } catch {
    // ignore
  }
  return "sample";
}

/**
 * Checks whether Neon Auth + Postgres are enabled on the server (memoized per session).
 */
export async function ensureCloudHealthChecked(): Promise<boolean> {
  if (snapshot.checkedHealth) {
    return snapshot.cloudAuthEnabled;
  }
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        neonDatabase?: boolean;
        neonAuth?: boolean;
      };
      const enabled = Boolean(data.neonDatabase && data.neonAuth);
      updateSnapshot({
        checkedHealth: true,
        cloudAuthEnabled: enabled,
      });
      return enabled;
    }
  } catch {
    // ignore network failure and fall back to local mode
  }
  updateSnapshot({
    checkedHealth: true,
    cloudAuthEnabled: false,
  });
  return false;
}

/**
 * Fetches the authenticated user's session from Neon Auth and hydrates their Neon Postgres workspace.
 */
export async function refreshCloudSessionAndWorkspace(options?: {
  starterMode?: "sample" | "clean";
}): Promise<CloudUserSession | null> {
  const enabled = await ensureCloudHealthChecked();
  if (!enabled) {
    updateSnapshot({
      sessionChecked: true,
      cloudSession: null,
      syncState: "guest",
      errorMessage: null,
    });
    return null;
  }

  try {
    const sessionRes = await neonAuthClient.getSession();
    const user = sessionRes?.data?.user;
    if (!user?.id || !user?.email) {
      updateSnapshot({
        sessionChecked: true,
        cloudSession: null,
        syncState: "guest",
        errorMessage: null,
      });
      return null;
    }

    const cloudSession: CloudUserSession = {
      accountId: user.id,
      fullName: user.name || user.email.split("@")[0] || "User",
      email: user.email,
      authMode: "cloud",
    };

    updateSnapshot({
      sessionChecked: true,
      cloudSession,
      syncState: snapshot.lastSyncedAt ? snapshot.syncState : "loading",
      errorMessage: null,
    });

    const starter = options?.starterMode ?? consumePendingStarterMode();
    const wsRes = await fetch(
      `/api/workspace?starter=${encodeURIComponent(starter)}`,
      { cache: "no-store" }
    );
    if (!wsRes.ok) {
      throw new Error(`Workspace fetch failed (${wsRes.status})`);
    }
    const payload = (await wsRes.json()) as CloudWorkspacePayload;

    if (activeMutationDepth === 0) {
      workspaceHydrator?.(payload);
    }

    updateSnapshot({
      cloudSession,
      syncState: "synced",
      lastSyncedAt: new Date().toISOString(),
      errorMessage: null,
    });
    return cloudSession;
  } catch (error) {
    const msg =
      error instanceof Error ? error.message : "Could not sync Neon workspace";
    updateSnapshot({
      syncState: "error",
      errorMessage: msg,
    });
    return snapshot.cloudSession;
  }
}

/**
 * Refreshes the cloud workspace from Neon Postgres if signed in.
 */
export async function refreshCloudWorkspace(): Promise<void> {
  if (!isCloudSessionActive()) return;
  await refreshCloudSessionAndWorkspace();
}

/**
 * Clears cloud session state cleanly after sign out.
 */
export function clearCloudSessionState() {
  updateSnapshot({
    cloudSession: null,
    syncState: "guest",
    lastSyncedAt: null,
    errorMessage: null,
  });
}

/**
 * Queues a differential mutation to Neon Postgres while keeping optimistic UI instantaneous.
 */
export function queueWorkspaceSync(mutation: PendingWorkspaceMutation): void {
  if (!isCloudSessionActive()) return;

  activeMutationDepth += 1;
  updateSnapshot({ syncState: "syncing", errorMessage: null });

  syncQueue = syncQueue
    .then(async () => {
      if (!isCloudSessionActive()) return;
      const res = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mutation),
      });
      if (!res.ok) {
        throw new Error(`Sync failed (${res.status})`);
      }
      const payload = (await res.json()) as CloudWorkspacePayload;
      if (activeMutationDepth === 1) {
        // Hydrate server-assigned fields (such as shareCode) after the final queued write
        workspaceHydrator?.(payload);
      }
      updateSnapshot({
        syncState: "synced",
        lastSyncedAt: new Date().toISOString(),
        errorMessage: null,
      });
    })
    .catch((error) => {
      updateSnapshot({
        syncState: "error",
        errorMessage:
          error instanceof Error
            ? error.message
            : "Failed to sync changes to cloud",
      });
    })
    .finally(() => {
      activeMutationDepth = Math.max(0, activeMutationDepth - 1);
    });
}

/**
 * Starts bootstrap once per browser session and listens for tab focus to pull friends' updates.
 */
export function bootstrapCloudSyncOnce(): void {
  if (typeof window === "undefined") return;
  if (!bootstrapPromise) {
    bootstrapPromise = refreshCloudSessionAndWorkspace().then(() => undefined);
  }
}

/**
 * React hook subscribing to live Neon Auth & Postgres cloud sync status.
 */
export function useCloudSyncStatus(): CloudSnapshot & {
  refreshNow: () => Promise<void>;
} {
  const snap = React.useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => snapshot,
    () => snapshot
  );

  const refreshNow = React.useCallback(async () => {
    await refreshCloudSessionAndWorkspace();
  }, []);

  return {
    ...snap,
    refreshNow,
  };
}
