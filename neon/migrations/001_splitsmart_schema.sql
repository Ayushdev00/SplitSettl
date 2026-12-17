-- splitsettl. Normalized Lakebase Postgres Schema (Neon)
-- All monetary amounts are stored in integer minor units (paise) to avoid floating-point drift.

CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id TEXT PRIMARY KEY,
  email TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  default_currency TEXT NOT NULL DEFAULT 'INR',
  upi_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.shared_groups (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  category TEXT NOT NULL DEFAULT 'friends'
    CHECK (category IN ('friends', 'trip', 'roommates', 'college', 'couple', 'family', 'custom')),
  share_code TEXT UNIQUE NOT NULL,
  is_demo_preset BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_access_members (
  group_id TEXT NOT NULL REFERENCES public.shared_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_access_members_user_id
  ON public.group_access_members(user_id);

CREATE TABLE IF NOT EXISTS public.group_participants (
  group_id TEXT NOT NULL REFERENCES public.shared_groups(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  linked_user_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, id)
);

CREATE TABLE IF NOT EXISTS public.group_expenses (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.shared_groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  category TEXT NOT NULL DEFAULT 'General',
  total_paise BIGINT NOT NULL CHECK (total_paise > 0),
  date_iso TEXT NOT NULL,
  split_method TEXT NOT NULL CHECK (split_method IN ('equal', 'exact', 'percentage', 'shares')),
  recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'weekly', 'monthly')),
  notes TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_expenses_group_id
  ON public.group_expenses(group_id, sort_order);

CREATE TABLE IF NOT EXISTS public.group_expense_payers (
  expense_id TEXT NOT NULL REFERENCES public.group_expenses(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  paid_paise BIGINT NOT NULL CHECK (paid_paise >= 0),
  PRIMARY KEY (expense_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.group_expense_splits (
  expense_id TEXT NOT NULL REFERENCES public.group_expenses(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  owed_paise BIGINT NOT NULL CHECK (owed_paise >= 0),
  PRIMARY KEY (expense_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.group_settlements (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.shared_groups(id) ON DELETE CASCADE,
  from_member_id TEXT NOT NULL,
  to_member_id TEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  date_iso TEXT NOT NULL,
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by_user_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_settlements_group_id
  ON public.group_settlements(group_id);

CREATE TABLE IF NOT EXISTS public.group_budgets (
  group_id TEXT PRIMARY KEY REFERENCES public.shared_groups(id) ON DELETE CASCADE,
  limit_paise BIGINT NOT NULL CHECK (limit_paise >= 0),
  period_start_iso TEXT NOT NULL,
  period_end_iso TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_activity_logs (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  actor_user_id TEXT,
  group_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  amount_paise BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_group_activity_logs_group_time
  ON public.group_activity_logs(group_id, created_at DESC);
