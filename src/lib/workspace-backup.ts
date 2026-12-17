import type { GroupBudgetConfig } from "@/lib/budget-analytics";
import type { ExpenseGroup } from "@/lib/group-ledger";
import type { ActivityLogEntry } from "@/lib/local-activity-store";

export interface WorkspaceBackupPayload {
  version: 1;
  exportedAtIso: string;
  groups: ExpenseGroup[];
  budgetsByGroup: Record<string, GroupBudgetConfig>;
  activity: ActivityLogEntry[];
}

/**
 * Serializes all saved groups, expenses, settlements, budgets, and activity history into a portable JSON backup.
 */
export function buildWorkspaceBackup(params: {
  groups: ExpenseGroup[];
  budgetsByGroup: Record<string, GroupBudgetConfig>;
  activity: ActivityLogEntry[];
  exportedAtIso: string;
}): WorkspaceBackupPayload {
  return {
    version: 1,
    exportedAtIso: params.exportedAtIso,
    groups: params.groups,
    budgetsByGroup: params.budgetsByGroup,
    activity: params.activity,
  };
}

/**
 * Validates and parses an uploaded JSON backup file before restoring local workspace state.
 */
export function parseWorkspaceBackup(
  rawJson: string
): { valid: true; data: WorkspaceBackupPayload } | { valid: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Partial<WorkspaceBackupPayload>;
    if (!parsed || typeof parsed !== "object") {
      return { valid: false, error: "Invalid backup file format." };
    }
    if (parsed.version !== 1) {
      return { valid: false, error: "Unsupported backup version." };
    }
    if (!Array.isArray(parsed.groups) || parsed.groups.length === 0) {
      return { valid: false, error: "Backup contains no groups." };
    }

    for (const grp of parsed.groups) {
      if (
        !grp ||
        typeof grp.id !== "string" ||
        typeof grp.name !== "string" ||
        !Array.isArray(grp.members) ||
        !Array.isArray(grp.expenses) ||
        !Array.isArray(grp.settlements)
      ) {
        return {
          valid: false,
          error: "One or more group records in the backup are malformed.",
        };
      }
    }

    const budgetsByGroup =
      parsed.budgetsByGroup &&
      typeof parsed.budgetsByGroup === "object" &&
      !Array.isArray(parsed.budgetsByGroup)
        ? parsed.budgetsByGroup
        : {};

    const activity = Array.isArray(parsed.activity) ? parsed.activity : [];

    return {
      valid: true,
      data: {
        version: 1,
        exportedAtIso:
          typeof parsed.exportedAtIso === "string"
            ? parsed.exportedAtIso
            : new Date().toISOString(),
        groups: parsed.groups,
        budgetsByGroup,
        activity,
      },
    };
  } catch {
    return { valid: false, error: "File is not valid JSON." };
  }
}
