"use client";

import * as React from "react";
import {
  bootstrapCloudSyncOnce,
  isCloudSessionActive,
  refreshCloudWorkspace,
  registerCloudWorkspaceHydrator,
} from "@/lib/cloud-sync";
import { hydrateActivityFromCloud } from "@/lib/local-activity-store";
import { hydrateBudgetsFromCloud } from "@/lib/local-budgets-store";
import { hydrateGroupsFromCloud } from "@/lib/local-groups-store";
import { hydrateProfileFromCloud } from "@/lib/local-profile-store";
import { notifyAllLocalStores } from "@/lib/local-store-factory";

/**
 * Registers cloud workspace hydrators and keeps authenticated Neon Postgres sessions
 * synchronized across tabs and devices.
 */
export function CloudWorkspaceBridge({
  children,
}: {
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    registerCloudWorkspaceHydrator((payload) => {
      hydrateProfileFromCloud(payload.profile);
      hydrateGroupsFromCloud(payload.groups);
      hydrateBudgetsFromCloud(payload.budgetsByGroup);
      hydrateActivityFromCloud(payload.activity);
      notifyAllLocalStores();
    });

    bootstrapCloudSyncOnce();

    const handleFocusOrVisible = () => {
      if (
        document.visibilityState === "visible" &&
        isCloudSessionActive()
      ) {
        void refreshCloudWorkspace();
      }
    };

    window.addEventListener("focus", handleFocusOrVisible);
    document.addEventListener("visibilitychange", handleFocusOrVisible);

    const intervalId = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        isCloudSessionActive()
      ) {
        void refreshCloudWorkspace();
      }
    }, 20_000);

    return () => {
      window.removeEventListener("focus", handleFocusOrVisible);
      document.removeEventListener("visibilitychange", handleFocusOrVisible);
      window.clearInterval(intervalId);
    };
  }, []);

  return <>{children}</>;
}
