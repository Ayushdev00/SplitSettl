import crypto from "node:crypto";
import type { PoolClient } from "pg";
import type { GroupBudgetConfig } from "@/lib/budget-analytics";
import {
  DEFAULT_DEMO_GROUPS,
  type ExpenseGroup,
  type GroupCategory,
  type GroupExpense,
  type GroupMember,
  type RecurrenceFrequency,
  type RecordedSettlement,
  type SplitMethod,
} from "@/lib/group-ledger";
import type { ActivityEventType, ActivityLogEntry } from "@/lib/local-activity-store";
import type { LocalUserProfile } from "@/lib/local-profile-store";
import { getNeonPool, withNeonTransaction } from "@/lib/neon/db";

export interface AuthenticatedNeonUser {
  id: string;
  name: string;
  email: string;
}

export interface CloudWorkspacePayload {
  profile: LocalUserProfile;
  groups: ExpenseGroup[];
  budgetsByGroup: Record<string, GroupBudgetConfig>;
  activity: ActivityLogEntry[];
}

export interface WorkspaceSyncMutation {
  profile?: Partial<LocalUserProfile>;
  upsertGroups?: ExpenseGroup[];
  deleteGroupIds?: string[];
  upsertBudgets?: GroupBudgetConfig[];
  appendActivities?: ActivityLogEntry[];
  clearActivity?: boolean;
}

function generateShareCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

function cloneSeedGroupsForUser(
  userName: string,
  starterMode: "sample" | "clean"
): ExpenseGroup[] {
  const cleanName = userName.trim() || "You";
  const suffix = crypto.randomUUID().slice(0, 8);

  if (starterMode === "clean") {
    return [
      {
        id: `grp-${suffix}-starter`,
        name: `${cleanName}'s First Group`,
        category: "friends",
        members: [
          { id: "self", name: cleanName },
          { id: "friend-1", name: "Friend" },
        ],
        expenses: [],
        settlements: [],
      },
    ];
  }

  return DEFAULT_DEMO_GROUPS.map((group, gIdx) => {
    const newGroupId = `grp-${suffix}-${gIdx + 1}`;
    const nextMembers = group.members.map((m, mIdx) =>
      gIdx === 0 && mIdx === 0 ? { ...m, name: cleanName } : { ...m }
    );
    const nextExpenses = group.expenses.map((exp, eIdx) => ({
      ...exp,
      id: `exp-${suffix}-${gIdx + 1}-${eIdx + 1}`,
    }));
    const nextSettlements = group.settlements.map((stl, sIdx) => ({
      ...stl,
      id: `stl-${suffix}-${gIdx + 1}-${sIdx + 1}`,
    }));

    return {
      ...group,
      id: newGroupId,
      members: nextMembers,
      expenses: nextExpenses,
      settlements: nextSettlements,
    };
  });
}

async function upsertSingleGroupTx(
  client: PoolClient,
  userId: string,
  group: ExpenseGroup
): Promise<string> {
  const existingRes = await client.query<{ id: string; owner_user_id: string }>(
    `SELECT id, owner_user_id FROM public.shared_groups WHERE id = $1`,
    [group.id]
  );

  let resolvedGroupId = group.id;
  if (existingRes.rowCount === 0) {
    const shareCode = group.shareCode?.trim().toUpperCase() || generateShareCode();
    await client.query(
      `INSERT INTO public.shared_groups (id, owner_user_id, name, category, share_code, is_demo_preset)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        resolvedGroupId,
        userId,
        group.name.slice(0, 120) || "Untitled Group",
        group.category || "friends",
        shareCode,
        Boolean(group.isDemoPreset),
      ]
    );
    await client.query(
      `INSERT INTO public.group_access_members (group_id, user_id, role)
       VALUES ($1, $2, 'owner')
       ON CONFLICT (group_id, user_id) DO NOTHING`,
      [resolvedGroupId, userId]
    );
  } else {
    const accessRes = await client.query(
      `SELECT 1 FROM public.group_access_members WHERE group_id = $1 AND user_id = $2`,
      [resolvedGroupId, userId]
    );
    if ((accessRes.rowCount ?? 0) === 0) {
      // Group ID collided with another user's private group (e.g., an un-namespaced guest preset ID);
      // clone into a fresh group owned by this user instead of mutating someone else's data.
      resolvedGroupId = `grp-${crypto.randomUUID().slice(0, 12)}`;
      const shareCode = generateShareCode();
      await client.query(
        `INSERT INTO public.shared_groups (id, owner_user_id, name, category, share_code, is_demo_preset)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          resolvedGroupId,
          userId,
          group.name.slice(0, 120) || "Untitled Group",
          group.category || "friends",
          shareCode,
          Boolean(group.isDemoPreset),
        ]
      );
      await client.query(
        `INSERT INTO public.group_access_members (group_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [resolvedGroupId, userId]
      );
    } else {
      await client.query(
        `UPDATE public.shared_groups
         SET name = $2, category = $3, is_demo_preset = $4, updated_at = NOW()
         WHERE id = $1`,
        [
          resolvedGroupId,
          group.name.slice(0, 120) || "Untitled Group",
          group.category || "friends",
          Boolean(group.isDemoPreset),
        ]
      );
    }
  }

  // Preserve linked_user_id associations while syncing participants for this group
  const existingLinked = await client.query<{ id: string; linked_user_id: string | null }>(
    `SELECT id, linked_user_id FROM public.group_participants WHERE group_id = $1`,
    [resolvedGroupId]
  );
  const linkedByParticipantId = new Map<string, string | null>();
  for (const row of existingLinked.rows) {
    if (row.linked_user_id) {
      linkedByParticipantId.set(row.id, row.linked_user_id);
    }
  }

  await client.query(`DELETE FROM public.group_participants WHERE group_id = $1`, [
    resolvedGroupId,
  ]);
  if (group.members.length > 0) {
    await client.query(
      `INSERT INTO public.group_participants (group_id, id, display_name, linked_user_id, sort_order)
       SELECT $1, u.id, u.display_name, u.linked_user_id, u.sort_order
       FROM UNNEST($2::text[], $3::text[], $4::text[], $5::int[])
         AS u(id, display_name, linked_user_id, sort_order)`,
      [
        resolvedGroupId,
        group.members.map((m) => m.id),
        group.members.map((m) => m.name.slice(0, 80) || "Member"),
        group.members.map((m) => linkedByParticipantId.get(m.id) ?? null),
        group.members.map((_, idx) => idx),
      ]
    );
  }

  // Replace expenses (+ payers & splits cascade via FK) using batched UNNEST inserts
  await client.query(`DELETE FROM public.group_expenses WHERE group_id = $1`, [
    resolvedGroupId,
  ]);
  if (group.expenses.length > 0) {
    await client.query(
      `INSERT INTO public.group_expenses
       (id, group_id, title, category, total_paise, date_iso, split_method, recurrence, notes, sort_order, created_by_user_id)
       SELECT u.id, $1, u.title, u.category, u.total_paise, u.date_iso, u.split_method, u.recurrence, u.notes, u.sort_order, $2
       FROM UNNEST($3::text[], $4::text[], $5::text[], $6::bigint[], $7::text[], $8::text[], $9::text[], $10::text[], $11::int[])
         AS u(id, title, category, total_paise, date_iso, split_method, recurrence, notes, sort_order)
       ON CONFLICT (id) DO UPDATE SET
         group_id = EXCLUDED.group_id,
         title = EXCLUDED.title,
         category = EXCLUDED.category,
         total_paise = EXCLUDED.total_paise,
         date_iso = EXCLUDED.date_iso,
         split_method = EXCLUDED.split_method,
         recurrence = EXCLUDED.recurrence,
         notes = EXCLUDED.notes,
         sort_order = EXCLUDED.sort_order,
         updated_at = NOW()`,
      [
        resolvedGroupId,
        userId,
        group.expenses.map((e) => e.id),
        group.expenses.map((e) => e.title.slice(0, 140) || "Expense"),
        group.expenses.map((e) => e.category || "General"),
        group.expenses.map((e) => Math.max(1, Math.round(e.totalPaise))),
        group.expenses.map((e) => e.dateIso),
        group.expenses.map((e) => e.splitMethod),
        group.expenses.map((e) => e.recurrence ?? "none"),
        group.expenses.map((e) => e.notes ?? null),
        group.expenses.map((_, idx) => idx),
      ]
    );

    const payerRows = group.expenses.flatMap((exp) =>
      exp.payers
        .filter((p) => p.paidPaise >= 0)
        .map((p) => ({
          expenseId: exp.id,
          memberId: p.memberId,
          paidPaise: Math.round(p.paidPaise),
        }))
    );
    if (payerRows.length > 0) {
      await client.query(
        `INSERT INTO public.group_expense_payers (expense_id, group_id, member_id, paid_paise)
         SELECT u.expense_id, $1, u.member_id, u.paid_paise
         FROM UNNEST($2::text[], $3::text[], $4::bigint[])
           AS u(expense_id, member_id, paid_paise)
         ON CONFLICT (expense_id, member_id) DO UPDATE SET paid_paise = EXCLUDED.paid_paise`,
        [
          resolvedGroupId,
          payerRows.map((r) => r.expenseId),
          payerRows.map((r) => r.memberId),
          payerRows.map((r) => r.paidPaise),
        ]
      );
    }

    const splitRows = group.expenses.flatMap((exp) =>
      exp.splits
        .filter((s) => s.owedPaise >= 0)
        .map((s) => ({
          expenseId: exp.id,
          memberId: s.memberId,
          owedPaise: Math.round(s.owedPaise),
        }))
    );
    if (splitRows.length > 0) {
      await client.query(
        `INSERT INTO public.group_expense_splits (expense_id, group_id, member_id, owed_paise)
         SELECT u.expense_id, $1, u.member_id, u.owed_paise
         FROM UNNEST($2::text[], $3::text[], $4::bigint[])
           AS u(expense_id, member_id, owed_paise)
         ON CONFLICT (expense_id, member_id) DO UPDATE SET owed_paise = EXCLUDED.owed_paise`,
        [
          resolvedGroupId,
          splitRows.map((r) => r.expenseId),
          splitRows.map((r) => r.memberId),
          splitRows.map((r) => r.owedPaise),
        ]
      );
    }
  }

  // Replace settlements
  await client.query(`DELETE FROM public.group_settlements WHERE group_id = $1`, [
    resolvedGroupId,
  ]);
  if (group.settlements.length > 0) {
    await client.query(
      `INSERT INTO public.group_settlements
       (id, group_id, from_member_id, to_member_id, amount_paise, date_iso, note, sort_order, created_by_user_id)
       SELECT u.id, $1, u.from_member_id, u.to_member_id, u.amount_paise, u.date_iso, u.note, u.sort_order, $2
       FROM UNNEST($3::text[], $4::text[], $5::text[], $6::bigint[], $7::text[], $8::text[], $9::int[])
         AS u(id, from_member_id, to_member_id, amount_paise, date_iso, note, sort_order)
       ON CONFLICT (id) DO UPDATE SET
         group_id = EXCLUDED.group_id,
         from_member_id = EXCLUDED.from_member_id,
         to_member_id = EXCLUDED.to_member_id,
         amount_paise = EXCLUDED.amount_paise,
         date_iso = EXCLUDED.date_iso,
         note = EXCLUDED.note,
         sort_order = EXCLUDED.sort_order`,
      [
        resolvedGroupId,
        userId,
        group.settlements.map((s) => s.id),
        group.settlements.map((s) => s.fromId),
        group.settlements.map((s) => s.toId),
        group.settlements.map((s) => Math.max(1, Math.round(s.amountPaise))),
        group.settlements.map((s) => s.dateIso),
        group.settlements.map((s) => s.note ?? null),
        group.settlements.map((_, idx) => idx),
      ]
    );
  }

  return resolvedGroupId;
}

/**
 * Loads (and on first login initializes) the full cloud workspace for an authenticated Neon user.
 */
export async function loadUserWorkspace(
  user: AuthenticatedNeonUser,
  options?: { starterMode?: "sample" | "clean" }
): Promise<CloudWorkspacePayload> {
  const pool = getNeonPool();
  if (!pool) {
    throw new Error("Neon database is not configured.");
  }

  // Ensure user profile row exists & check whether user already has any groups
  const profileCheck = await pool.query<{
    display_name: string;
    default_currency: string;
    upi_id: string;
  }>(
    `SELECT display_name, default_currency, upi_id FROM public.user_profiles WHERE user_id = $1`,
    [user.id]
  );

  if ((profileCheck.rowCount ?? 0) === 0) {
    await withNeonTransaction(async (client) => {
      await client.query(
        `INSERT INTO public.user_profiles (user_id, email, display_name, default_currency, upi_id)
         VALUES ($1, $2, $3, 'INR', '')
         ON CONFLICT (user_id) DO NOTHING`,
        [user.id, user.email, user.name || user.email.split("@")[0] || "User"]
      );

      const existingAccess = await client.query(
        `SELECT 1 FROM public.group_access_members WHERE user_id = $1 LIMIT 1`,
        [user.id]
      );
      if ((existingAccess.rowCount ?? 0) === 0) {
        const seededGroups = cloneSeedGroupsForUser(
          user.name || user.email.split("@")[0] || "User",
          options?.starterMode ?? "sample"
        );
        for (const group of seededGroups) {
          await upsertSingleGroupTx(client, user.id, group);
        }
      }
    });
  }

  const profileRes = await pool.query<{
    display_name: string;
    default_currency: string;
    upi_id: string;
  }>(
    `SELECT display_name, default_currency, upi_id FROM public.user_profiles WHERE user_id = $1`,
    [user.id]
  );
  const profileRow = profileRes.rows[0];
  const profile: LocalUserProfile = {
    displayName:
      profileRow?.display_name || user.name || user.email.split("@")[0] || "User",
    defaultCurrency: "INR",
    upiId: profileRow?.upi_id ?? "",
  };

  const groupsRes = await pool.query<{
    id: string;
    name: string;
    category: string;
    share_code: string;
    is_demo_preset: boolean;
  }>(
    `SELECT g.id, g.name, g.category, g.share_code, g.is_demo_preset
     FROM public.shared_groups g
     INNER JOIN public.group_access_members gam ON gam.group_id = g.id
     WHERE gam.user_id = $1
     ORDER BY g.created_at ASC`,
    [user.id]
  );

  const groupIds = groupsRes.rows.map((g) => g.id);
  if (groupIds.length === 0) {
    return {
      profile,
      groups: [],
      budgetsByGroup: {},
      activity: [],
    };
  }

  const [participantsRes, expensesRes, payersRes, splitsRes, settlementsRes, budgetsRes, activityRes] =
    await Promise.all([
      pool.query<{
        group_id: string;
        id: string;
        display_name: string;
      }>(
        `SELECT group_id, id, display_name
         FROM public.group_participants
         WHERE group_id = ANY($1::text[])
         ORDER BY sort_order ASC`,
        [groupIds]
      ),
      pool.query<{
        id: string;
        group_id: string;
        title: string;
        category: string;
        total_paise: string;
        date_iso: string;
        split_method: string;
        recurrence: string;
        notes: string | null;
      }>(
        `SELECT id, group_id, title, category, total_paise, date_iso, split_method, recurrence, notes
         FROM public.group_expenses
         WHERE group_id = ANY($1::text[])
         ORDER BY sort_order ASC, created_at DESC`,
        [groupIds]
      ),
      pool.query<{
        expense_id: string;
        member_id: string;
        paid_paise: string;
      }>(
        `SELECT expense_id, member_id, paid_paise
         FROM public.group_expense_payers
         WHERE group_id = ANY($1::text[])`,
        [groupIds]
      ),
      pool.query<{
        expense_id: string;
        member_id: string;
        owed_paise: string;
      }>(
        `SELECT expense_id, member_id, owed_paise
         FROM public.group_expense_splits
         WHERE group_id = ANY($1::text[])`,
        [groupIds]
      ),
      pool.query<{
        id: string;
        group_id: string;
        from_member_id: string;
        to_member_id: string;
        amount_paise: string;
        date_iso: string;
        note: string | null;
      }>(
        `SELECT id, group_id, from_member_id, to_member_id, amount_paise, date_iso, note
         FROM public.group_settlements
         WHERE group_id = ANY($1::text[])
         ORDER BY sort_order ASC, created_at DESC`,
        [groupIds]
      ),
      pool.query<{
        group_id: string;
        limit_paise: string;
        period_start_iso: string;
        period_end_iso: string;
      }>(
        `SELECT group_id, limit_paise, period_start_iso, period_end_iso
         FROM public.group_budgets
         WHERE group_id = ANY($1::text[])`,
        [groupIds]
      ),
      pool.query<{
        id: string;
        group_id: string;
        group_name: string;
        event_type: string;
        summary: string;
        amount_paise: string | null;
        created_at: Date;
      }>(
        `SELECT id, group_id, group_name, event_type, summary, amount_paise, created_at
         FROM public.group_activity_logs
         WHERE group_id = ANY($1::text[]) OR actor_user_id = $2
         ORDER BY created_at DESC
         LIMIT 250`,
        [groupIds, user.id]
      ),
    ]);

  const participantsByGroup = new Map<string, GroupMember[]>();
  for (const row of participantsRes.rows) {
    const arr = participantsByGroup.get(row.group_id) ?? [];
    arr.push({ id: row.id, name: row.display_name });
    participantsByGroup.set(row.group_id, arr);
  }

  const payersByExpense = new Map<string, { memberId: string; paidPaise: number }[]>();
  for (const row of payersRes.rows) {
    const arr = payersByExpense.get(row.expense_id) ?? [];
    arr.push({ memberId: row.member_id, paidPaise: Number(row.paid_paise) });
    payersByExpense.set(row.expense_id, arr);
  }

  const splitsByExpense = new Map<string, { memberId: string; owedPaise: number }[]>();
  for (const row of splitsRes.rows) {
    const arr = splitsByExpense.get(row.expense_id) ?? [];
    arr.push({ memberId: row.member_id, owedPaise: Number(row.owed_paise) });
    splitsByExpense.set(row.expense_id, arr);
  }

  const expensesByGroup = new Map<string, GroupExpense[]>();
  for (const row of expensesRes.rows) {
    const arr = expensesByGroup.get(row.group_id) ?? [];
    arr.push({
      id: row.id,
      title: row.title,
      category: row.category,
      totalPaise: Number(row.total_paise),
      dateIso: row.date_iso,
      splitMethod: row.split_method as SplitMethod,
      payers: payersByExpense.get(row.id) ?? [],
      splits: splitsByExpense.get(row.id) ?? [],
      recurrence: row.recurrence as RecurrenceFrequency,
      ...(row.notes ? { notes: row.notes } : {}),
    });
    expensesByGroup.set(row.group_id, arr);
  }

  const settlementsByGroup = new Map<string, RecordedSettlement[]>();
  for (const row of settlementsRes.rows) {
    const arr = settlementsByGroup.get(row.group_id) ?? [];
    arr.push({
      id: row.id,
      fromId: row.from_member_id,
      toId: row.to_member_id,
      amountPaise: Number(row.amount_paise),
      dateIso: row.date_iso,
      ...(row.note ? { note: row.note } : {}),
    });
    settlementsByGroup.set(row.group_id, arr);
  }

  const groups: ExpenseGroup[] = groupsRes.rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category as GroupCategory,
    members: participantsByGroup.get(row.id) ?? [],
    expenses: expensesByGroup.get(row.id) ?? [],
    settlements: settlementsByGroup.get(row.id) ?? [],
    isDemoPreset: row.is_demo_preset,
    shareCode: row.share_code,
  }));

  const budgetsByGroup: Record<string, GroupBudgetConfig> = {};
  for (const row of budgetsRes.rows) {
    budgetsByGroup[row.group_id] = {
      groupId: row.group_id,
      limitPaise: Number(row.limit_paise),
      startDateIso: row.period_start_iso,
      endDateIso: row.period_end_iso,
    };
  }

  const activity: ActivityLogEntry[] = activityRes.rows.map((row) => ({
    id: row.id,
    timestampIso:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
    type: row.event_type as ActivityEventType,
    groupId: row.group_id,
    groupName: row.group_name,
    summary: row.summary,
    ...(row.amount_paise !== null ? { amountPaise: Number(row.amount_paise) } : {}),
  }));

  return {
    profile,
    groups,
    budgetsByGroup,
    activity,
  };
}

/**
 * Applies differential workspace mutations atomically inside a Neon Postgres transaction
 * and returns the latest synced workspace state.
 */
export async function syncUserWorkspace(
  user: AuthenticatedNeonUser,
  mutation: WorkspaceSyncMutation
): Promise<CloudWorkspacePayload> {
  await withNeonTransaction(async (client) => {
    await client.query(
      `INSERT INTO public.user_profiles (user_id, email, display_name, default_currency, upi_id)
       VALUES ($1, $2, $3, 'INR', '')
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id, user.email, user.name || user.email.split("@")[0] || "User"]
    );

    if (mutation.profile) {
      await client.query(
        `UPDATE public.user_profiles
         SET display_name = COALESCE($2, display_name),
             upi_id = COALESCE($3, upi_id),
             updated_at = NOW()
         WHERE user_id = $1`,
        [
          user.id,
          typeof mutation.profile.displayName === "string"
            ? mutation.profile.displayName.trim() || user.name
            : null,
          typeof mutation.profile.upiId === "string"
            ? mutation.profile.upiId.trim()
            : null,
        ]
      );
    }

    if (mutation.upsertGroups?.length) {
      for (const group of mutation.upsertGroups) {
        await upsertSingleGroupTx(client, user.id, group);
      }
    }

    if (mutation.deleteGroupIds?.length) {
      for (const groupId of mutation.deleteGroupIds) {
        const groupRow = await client.query<{ owner_user_id: string }>(
          `SELECT owner_user_id FROM public.shared_groups WHERE id = $1`,
          [groupId]
        );
        if ((groupRow.rowCount ?? 0) > 0) {
          if (groupRow.rows[0].owner_user_id === user.id) {
            await client.query(`DELETE FROM public.shared_groups WHERE id = $1`, [
              groupId,
            ]);
          } else {
            await client.query(
              `DELETE FROM public.group_access_members WHERE group_id = $1 AND user_id = $2`,
              [groupId, user.id]
            );
          }
        }
      }
    }

    if (mutation.upsertBudgets?.length) {
      for (const budget of mutation.upsertBudgets) {
        const access = await client.query(
          `SELECT 1 FROM public.group_access_members WHERE group_id = $1 AND user_id = $2`,
          [budget.groupId, user.id]
        );
        if ((access.rowCount ?? 0) > 0) {
          await client.query(
            `INSERT INTO public.group_budgets (group_id, limit_paise, period_start_iso, period_end_iso, updated_at)
             VALUES ($1, $2, $3, $4, NOW())
             ON CONFLICT (group_id) DO UPDATE SET
               limit_paise = EXCLUDED.limit_paise,
               period_start_iso = EXCLUDED.period_start_iso,
               period_end_iso = EXCLUDED.period_end_iso,
               updated_at = NOW()`,
            [
              budget.groupId,
              Math.max(0, Math.round(budget.limitPaise)),
              budget.startDateIso,
              budget.endDateIso,
            ]
          );
        }
      }
    }

    if (mutation.clearActivity) {
      await client.query(
        `DELETE FROM public.group_activity_logs WHERE actor_user_id = $1`,
        [user.id]
      );
    }

    if (mutation.appendActivities?.length) {
      for (const entry of mutation.appendActivities) {
        await client.query(
          `INSERT INTO public.group_activity_logs
           (id, group_id, actor_user_id, group_name, event_type, summary, amount_paise, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO NOTHING`,
          [
            entry.id,
            entry.groupId,
            user.id,
            entry.groupName,
            entry.type,
            entry.summary,
            entry.amountPaise !== undefined ? Math.round(entry.amountPaise) : null,
            entry.timestampIso || new Date().toISOString(),
          ]
        );
      }
    }
  });

  return loadUserWorkspace(user);
}

/**
 * Fetches invite preview metadata by share code (safe public metadata only).
 */
export async function previewGroupByShareCode(
  shareCode: string,
  userId?: string | null
): Promise<{
  groupId: string;
  name: string;
  category: string;
  participantCount: number;
  alreadyJoined: boolean;
} | null> {
  const pool = getNeonPool();
  if (!pool) return null;

  const cleanCode = shareCode.trim().toUpperCase();
  if (!cleanCode) return null;

  const groupRes = await pool.query<{
    id: string;
    name: string;
    category: string;
  }>(
    `SELECT id, name, category FROM public.shared_groups WHERE share_code = $1`,
    [cleanCode]
  );

  if ((groupRes.rowCount ?? 0) === 0) {
    return null;
  }

  const group = groupRes.rows[0];
  const countRes = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM public.group_participants WHERE group_id = $1`,
    [group.id]
  );

  let alreadyJoined = false;
  if (userId) {
    const memberRes = await pool.query(
      `SELECT 1 FROM public.group_access_members WHERE group_id = $1 AND user_id = $2`,
      [group.id, userId]
    );
    alreadyJoined = (memberRes.rowCount ?? 0) > 0;
  }

  return {
    groupId: group.id,
    name: group.name,
    category: group.category,
    participantCount: Number(countRes.rows[0]?.count ?? 0),
    alreadyJoined,
  };
}

/**
 * Adds an authenticated user as a collaborator on a shared group using its share code.
 */
export async function joinGroupByShareCode(
  user: AuthenticatedNeonUser,
  shareCode: string
): Promise<{ ok: true; groupId: string; groupName: string } | { ok: false; error: string }> {
  const cleanCode = shareCode.trim().toUpperCase();
  if (!cleanCode) {
    return { ok: false, error: "Invalid invite code." };
  }

  return withNeonTransaction(async (client) => {
    const groupRes = await client.query<{ id: string; name: string }>(
      `SELECT id, name FROM public.shared_groups WHERE share_code = $1`,
      [cleanCode]
    );
    if ((groupRes.rowCount ?? 0) === 0) {
      return { ok: false, error: "Group invite link was not found or expired." };
    }

    const group = groupRes.rows[0];

    await client.query(
      `INSERT INTO public.user_profiles (user_id, email, display_name, default_currency, upi_id)
       VALUES ($1, $2, $3, 'INR', '')
       ON CONFLICT (user_id) DO NOTHING`,
      [user.id, user.email, user.name || user.email.split("@")[0] || "User"]
    );

    const existingAccess = await client.query(
      `SELECT 1 FROM public.group_access_members WHERE group_id = $1 AND user_id = $2`,
      [group.id, user.id]
    );

    if ((existingAccess.rowCount ?? 0) === 0) {
      await client.query(
        `INSERT INTO public.group_access_members (group_id, user_id, role)
         VALUES ($1, $2, 'member')`,
        [group.id, user.id]
      );

      // Ensure user also appears as a ledger participant if no matching display name exists
      const participantName = (user.name || user.email.split("@")[0] || "Friend").slice(0, 80);
      const existingParticipants = await client.query<{
        id: string;
        display_name: string;
        linked_user_id: string | null;
        sort_order: number;
      }>(
        `SELECT id, display_name, linked_user_id, sort_order
         FROM public.group_participants
         WHERE group_id = $1
         ORDER BY sort_order ASC`,
        [group.id]
      );

      const alreadyLinked = existingParticipants.rows.some(
        (p) => p.linked_user_id === user.id
      );
      const nameMatch = existingParticipants.rows.find(
        (p) =>
          p.display_name.trim().toLowerCase() === participantName.trim().toLowerCase()
      );

      if (!alreadyLinked) {
        if (nameMatch) {
          await client.query(
            `UPDATE public.group_participants SET linked_user_id = $3
             WHERE group_id = $1 AND id = $2`,
            [group.id, nameMatch.id, user.id]
          );
        } else {
          const nextOrder = existingParticipants.rows.length;
          await client.query(
            `INSERT INTO public.group_participants (group_id, id, display_name, linked_user_id, sort_order)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              group.id,
              `usr-${user.id.slice(0, 8)}`,
              participantName,
              user.id,
              nextOrder,
            ]
          );
        }
      }

      await client.query(
        `INSERT INTO public.group_activity_logs
         (id, group_id, actor_user_id, group_name, event_type, summary)
         VALUES ($1, $2, $3, $4, 'member_added', $5)`,
        [
          `act-join-${crypto.randomUUID().slice(0, 12)}`,
          group.id,
          user.id,
          group.name,
          `${participantName} joined "${group.name}" via invite link`,
        ]
      );
    }

    return { ok: true, groupId: group.id, groupName: group.name };
  });
}
