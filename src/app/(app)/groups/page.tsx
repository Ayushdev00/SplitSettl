"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { GroupLedgerWorkspace } from "@/components/workspace/group-ledger-workspace";

function GroupsWorkspaceWithQuery() {
  const searchParams = useSearchParams();
  const groupId = searchParams.get("group") ?? undefined;
  return (
    <GroupLedgerWorkspace
      key={groupId ?? "default"}
      initialGroupId={groupId}
    />
  );
}

/**
 * Dedicated Groups & Expenses workspace page.
 */
export default function GroupsPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Groups &amp; Expenses
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Dedicated workspace for group ledgers, member management, and
            simplified balances.
          </p>
        </div>
      </div>

      <React.Suspense
        fallback={
          <div className="rounded-[18px] border border-border bg-surface p-6 text-sm text-muted-foreground">
            Loading workspace...
          </div>
        }
      >
        <GroupsWorkspaceWithQuery />
      </React.Suspense>
    </div>
  );
}
