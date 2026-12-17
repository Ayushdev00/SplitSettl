"use client";

import * as React from "react";
import { isCloudSessionActive, queueWorkspaceSync } from "@/lib/cloud-sync";
import { getScopedStorageKey } from "@/lib/local-auth-store";
import { createLocalJsonStore } from "@/lib/local-store-factory";

export interface LocalUserProfile {
  displayName: string;
  defaultCurrency: "INR";
  upiId: string;
}

const DEFAULT_PROFILE: LocalUserProfile = {
  displayName: "Aarav",
  defaultCurrency: "INR",
  upiId: "",
};

const profileStore = createLocalJsonStore<LocalUserProfile>(
  () => getScopedStorageKey("profile", "splitsmart.localProfile.v1"),
  DEFAULT_PROFILE,
  (value): value is LocalUserProfile =>
    typeof value === "object" &&
    value !== null &&
    typeof (value as LocalUserProfile).displayName === "string"
);

export function hydrateProfileFromCloud(next: LocalUserProfile) {
  profileStore.write(next);
}

/**
 * Persistent account-scoped user persona with Neon Postgres cloud sync when signed in.
 */
export function useLocalProfile() {
  const profile = profileStore.useStore();

  const updateProfile = React.useCallback(
    (patch: Partial<LocalUserProfile>) => {
      profileStore.update((prev) => ({
        ...prev,
        ...patch,
      }));
      if (isCloudSessionActive()) {
        queueWorkspaceSync({ profile: patch });
      }
    },
    []
  );

  return {
    profile,
    updateProfile,
  };
}
