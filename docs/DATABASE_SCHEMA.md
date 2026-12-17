# Database Schema (`neon/migrations/001_splitsmart_schema.sql`)

> **Status:** Executed live on Neon Lakebase Postgres (`gentle-wildflower-66178007`, branch `production` / `br-mute-shape-biyweygj`), alongside Neon Managed Better Auth (`neon_auth` schema). Local guest mode uses `localStorage`; authenticated accounts sync transactionally to Neon Postgres.

## Core Design Principles
1. **Minor-unit integers (`BIGINT`)** for all monetary columns (`total_paise`, `paid_paise`, `owed_paise`, `amount_paise`, `limit_paise`) — zero floating-point drift.
2. **Normalized Relational Schema** with foreign keys (`ON DELETE CASCADE`) and indexes across groups, participants, expenses, payers, splits, settlements, budgets, and activity logs.
3. **Server-Side Session Enforcement** via `@neon/auth/next/server` (`auth.getSession()`) and `group_access_members` ownership/membership verification in `/api/workspace` and `/api/groups/join`.

## Implemented Neon Tables (`public` schema)
- `user_profiles`: User display name, email, default currency (`INR`), UPI ID, keyed by Neon Auth `user_id`.
- `shared_groups`: Group metadata (`id`, `owner_user_id`, `name`, `category`, unique `share_code`, `is_demo_preset`).
- `group_access_members`: Multi-user collaboration table linking `(group_id, user_id)` with role (`owner` | `member`) so invited friends share live groups.
- `group_participants`: Ledger participants inside each group (`group_id`, `id`, `display_name`, optional `linked_user_id`, `sort_order`).
- `group_expenses`: Expense records (`id`, `group_id`, `title`, `category`, `total_paise`, `date_iso`, `split_method`, `recurrence`, `notes`).
- `group_expense_payers`: Normalized payers per expense (`expense_id`, `member_id`, `paid_paise`).
- `group_expense_splits`: Normalized participant allocations per expense (`expense_id`, `member_id`, `owed_paise`).
- `group_settlements`: Recorded manual settlements (`id`, `group_id`, `from_member_id`, `to_member_id`, `amount_paise`, `date_iso`, `note`).
- `group_budgets`: Group budget targets (`group_id`, `limit_paise`, `period_start_iso`, `period_end_iso`).
- `group_activity_logs`: Audit trail (`id`, `group_id`, `actor_user_id`, `group_name`, `event_type`, `summary`, `amount_paise`, `created_at`).
