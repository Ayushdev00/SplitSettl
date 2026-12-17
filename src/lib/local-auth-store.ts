"use client";

import {
  clearCloudSessionState,
  ensureCloudHealthChecked,
  getCloudSnapshot,
  refreshCloudSessionAndWorkspace,
  setPendingStarterMode,
  useCloudSyncStatus,
} from "@/lib/cloud-sync";
import { DEFAULT_DEMO_GROUPS } from "@/lib/group-ledger";
import {
  createLocalJsonStore,
  notifyAllLocalStores,
} from "@/lib/local-store-factory";
import { neonAuthClient } from "@/lib/neon/auth-client";

export interface LocalAccountRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  createdAtIso: string;
}

export interface LocalSession {
  accountId: string;
  fullName: string;
  email: string;
  authMode?: "cloud" | "local";
}

const accountsStore = createLocalJsonStore<LocalAccountRecord[]>(
  "splitsmart.localAccounts.v1",
  [],
  (value): value is LocalAccountRecord[] => Array.isArray(value)
);

const sessionStore = createLocalJsonStore<LocalSession | null>(
  "splitsmart.localSession.v1",
  null,
  (value): value is LocalSession | null =>
    value === null ||
    (typeof value === "object" &&
      typeof (value as LocalSession).accountId === "string" &&
      typeof (value as LocalSession).email === "string")
);

/**
 * Returns the active account scope ("guest" when signed out).
 * Prefers authenticated Neon Cloud user ID when signed into cloud sync.
 */
export function getActiveAccountScope(): string {
  const cloud = getCloudSnapshot();
  if (cloud.cloudSession?.accountId) {
    return cloud.cloudSession.accountId;
  }
  const session = sessionStore.read();
  return session?.accountId ?? "guest";
}

/**
 * Resolves a localStorage key scoped to the active account (preserving legacy guest keys).
 */
export function getScopedStorageKey(resource: string, legacyGuestKey: string): string {
  const scope = getActiveAccountScope();
  if (scope === "guest") {
    return legacyGuestKey;
  }
  return `splitsmart.u.${scope}.${resource}.v1`;
}

export async function hashPasswordSha256(password: string): Promise<string> {
  if (typeof window !== "undefined" && window.crypto?.subtle) {
    const encoded = new TextEncoder().encode(`splitsmart:${password}`);
    const digest = await window.crypto.subtle.digest("SHA-256", encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    hash = (hash * 31 + password.charCodeAt(i)) | 0;
  }
  return `fallback-${Math.abs(hash)}`;
}

/**
 * Registers a new user account via Neon Auth (Cloud Sync) when configured on the server,
 * falling back to isolated local browser accounts when offline/unconfigured.
 */
export async function registerLocalAccount(params: {
  fullName: string;
  email: string;
  password: string;
  seedSampleGroups?: boolean;
}): Promise<{ ok: true; session: LocalSession } | { ok: false; error: string }> {
  const fullName = params.fullName.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (fullName.length < 2) {
    return {
      ok: false,
      error: "Please enter your full name (at least 2 characters).",
    };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (password.length < 6) {
    return {
      ok: false,
      error: "Password must be at least 6 characters long.",
    };
  }

  const cloudEnabled = await ensureCloudHealthChecked();
  if (cloudEnabled) {
    const starterMode = params.seedSampleGroups === false ? "clean" : "sample";
    setPendingStarterMode(starterMode);

    try {
      const { data, error } = await neonAuthClient.signUp.email({
        email,
        password,
        name: fullName,
      });

      if (error) {
        return {
          ok: false,
          error: error.message || "Could not create account. Please try again.",
        };
      }

      const cloudSession = await refreshCloudSessionAndWorkspace({ starterMode });
      const resolvedUser = cloudSession ?? {
        accountId: data?.user?.id ?? `cloud-${Date.now()}`,
        fullName: data?.user?.name || fullName,
        email: data?.user?.email || email,
        authMode: "cloud" as const,
      };
      notifyAllLocalStores();
      return { ok: true, session: resolvedUser };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Cloud registration failed. Please try again.",
      };
    }
  }

  // Local browser account fallback
  const existing = accountsStore.read();
  if (existing.some((acc) => acc.email === email)) {
    return {
      ok: false,
      error: "An account with this email already exists. Please sign in instead.",
    };
  }

  const accountId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `usr-${Date.now()}`;

  const passwordHash = await hashPasswordSha256(password);

  const record: LocalAccountRecord = {
    id: accountId,
    fullName,
    email,
    passwordHash,
    createdAtIso: new Date().toISOString(),
  };

  accountsStore.write([...existing, record]);

  const session: LocalSession = {
    accountId,
    fullName,
    email,
    authMode: "local",
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        `splitsmart.u.${accountId}.profile.v1`,
        JSON.stringify({
          displayName: fullName,
          defaultCurrency: "INR",
          upiId: "",
        })
      );

      if (params.seedSampleGroups !== false) {
        const seeded = DEFAULT_DEMO_GROUPS.map((g, idx) =>
          idx === 0
            ? {
                ...g,
                members: g.members.map((m, mIdx) =>
                  mIdx === 0 ? { ...m, name: fullName } : m
                ),
              }
            : g
        );
        window.localStorage.setItem(
          `splitsmart.u.${accountId}.groups.v1`,
          JSON.stringify(seeded)
        );
      } else {
        window.localStorage.setItem(
          `splitsmart.u.${accountId}.groups.v1`,
          JSON.stringify([
            {
              id: `grp-${accountId.slice(0, 8)}`,
              name: `${fullName}'s First Group`,
              category: "friends",
              members: [
                { id: "self", name: fullName },
                { id: "friend-1", name: "Friend" },
              ],
              expenses: [],
              settlements: [],
            },
          ])
        );
      }
    } catch {
      // Ignore storage write issues
    }
  }

  sessionStore.write(session);
  notifyAllLocalStores();

  return { ok: true, session };
}

/**
 * Signs in via Neon Auth (Cloud Sync) when configured, or local browser credentials otherwise.
 */
export async function loginLocalAccount(params: {
  email: string;
  password: string;
}): Promise<{ ok: true; session: LocalSession } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  const cloudEnabled = await ensureCloudHealthChecked();
  if (cloudEnabled) {
    try {
      const { data, error } = await neonAuthClient.signIn.email({
        email,
        password,
      });

      if (error) {
        return {
          ok: false,
          error: error.message || "Invalid email or password.",
        };
      }

      const cloudSession = await refreshCloudSessionAndWorkspace();
      const resolvedUser: LocalSession = cloudSession ?? {
        accountId: data?.user?.id ?? `cloud-${Date.now()}`,
        fullName: data?.user?.name || email.split("@")[0] || "User",
        email: data?.user?.email || email,
        authMode: "cloud",
      };
      notifyAllLocalStores();
      return { ok: true, session: resolvedUser };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : "Could not sign in right now.",
      };
    }
  }

  const accounts = accountsStore.read();
  const match = accounts.find((acc) => acc.email === email);
  if (!match) {
    return { ok: false, error: "No account found with this email." };
  }

  const passwordHash = await hashPasswordSha256(password);
  if (match.passwordHash !== passwordHash) {
    return { ok: false, error: "Incorrect password. Please try again." };
  }

  const session: LocalSession = {
    accountId: match.id,
    fullName: match.fullName,
    email: match.email,
    authMode: "local",
  };
  sessionStore.write(session);
  notifyAllLocalStores();

  return { ok: true, session };
}

/**
 * Initiates Google OAuth via Neon Auth (Managed Better Auth).
 */
export async function signInWithNeonGoogle(callbackPath = "/dashboard") {
  await neonAuthClient.signIn.social({
    provider: "google",
    callbackURL: callbackPath,
  });
}

/**
 * Sends a 6-digit password reset OTP code to the user's email via Neon Auth.
 */
export async function requestPasswordResetOtp(
  rawEmail: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  const cloudEnabled = await ensureCloudHealthChecked();
  if (!cloudEnabled) {
    return {
      ok: false,
      error: "Email password reset requires Neon Cloud Auth to be enabled.",
    };
  }

  try {
    const { error } = await neonAuthClient.emailOtp.requestPasswordReset({
      email,
    });
    if (error) {
      return {
        ok: false,
        error: error.message || "Could not send reset code. Please try again.",
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Network error while requesting reset code.",
    };
  }
}

/**
 * Verifies the 6-digit email OTP and updates the user's password via Neon Auth.
 */
export async function resetPasswordWithOtp(params: {
  email: string;
  otp: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = params.email.trim().toLowerCase();
  const otp = params.otp.trim();
  const password = params.newPassword;

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (otp.length < 4) {
    return { ok: false, error: "Please enter the verification code from your email." };
  }
  if (password.length < 6) {
    return { ok: false, error: "New password must be at least 6 characters long." };
  }

  const cloudEnabled = await ensureCloudHealthChecked();
  if (!cloudEnabled) {
    return {
      ok: false,
      error: "Email password reset requires Neon Cloud Auth to be enabled.",
    };
  }

  try {
    const { error } = await neonAuthClient.emailOtp.resetPassword({
      email,
      otp,
      password,
    });
    if (error) {
      return {
        ok: false,
        error: error.message || "Invalid or expired reset code. Please try again.",
      };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Network error while resetting password.",
    };
  }
}

/**
 * Signs out of the active Neon cloud session (and/or local account) back to guest mode.
 */
export async function logoutLocalAccount() {
  const cloud = getCloudSnapshot();
  if (cloud.cloudSession) {
    try {
      await neonAuthClient.signOut();
    } catch {
      // Clear local session state even if network request fails
    }
    clearCloudSessionState();
  }
  sessionStore.write(null);
  notifyAllLocalStores();
}

/**
 * Reactive hook exposing current session (Neon Cloud or Local), registered device accounts, and cloud status.
 */
export function useLocalAuth() {
  const localSession = sessionStore.useStore();
  const accounts = accountsStore.useStore();
  const cloud = useCloudSyncStatus();

  const activeSession: LocalSession | null = cloud.cloudSession ?? localSession;
  const authMode: "cloud" | "local" | "guest" = cloud.cloudSession
    ? "cloud"
    : localSession
      ? "local"
      : "guest";

  return {
    session: activeSession,
    accounts,
    isSignedIn: Boolean(activeSession),
    cloudAuthEnabled: cloud.cloudAuthEnabled,
    checkedHealth: cloud.checkedHealth,
    sessionChecked: cloud.sessionChecked,
    syncState: cloud.syncState,
    lastSyncedAt: cloud.lastSyncedAt,
    authMode,
  };
}
