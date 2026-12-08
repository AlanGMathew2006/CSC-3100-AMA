-- In-app notifications: the spending-pace warning and meal reminders (packages/shared/src/
-- notifications.ts has the rules; services/notification-service.ts creates them). Additive only:
-- a new table and new nullable/defaulted preference columns. Safe to run more than once.

-- Meal reminder settings: local "HH:MM" times (null = no reminder) on the chosen days. Times are in
-- the student's own time zone, which the app sends with each check (no time zone is stored).
alter table public.user_preferences
  add column if not exists meal_reminder_days text[] not null default '{}',
  add column if not exists breakfast_reminder text,
  add column if not exists lunch_reminder text,
  add column if not exists dinner_reminder text;

alter table public.user_preferences drop constraint if exists user_preferences_meal_reminders_check;
alter table public.user_preferences add constraint user_preferences_meal_reminders_check check (
  meal_reminder_days <@ array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']::text[]
  and (breakfast_reminder is null or breakfast_reminder ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (lunch_reminder is null or lunch_reminder ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  and (dinner_reminder is null or dinner_reminder ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
  -- In order: breakfast before lunch before dinner ("HH:MM" compares as text).
  and (breakfast_reminder is null or lunch_reminder is null or breakfast_reminder < lunch_reminder)
  and (lunch_reminder is null or dinner_reminder is null or lunch_reminder < dinner_reminder)
  and (breakfast_reminder is null or dinner_reminder is null or breakfast_reminder < dinner_reminder)
);

-- One row per notification shown. Rows are kept as a record (no automatic deletion):
-- dismissed_at hides one the student closed; resolved_at hides one whose condition no longer
-- applies (back on pace, a reminder's meal was logged or its time passed).
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('budget_pace', 'meal_reminder')),
  -- 'budget_pace', or 'meal_reminder:<slot>:<local date>'
  dedupe_key text not null check (char_length(dedupe_key) <= 80),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 600),
  action text check (action in ('budget', 'log_meal')),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  dismissed_at timestamptz,
  resolved_at timestamptz
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
-- At most one open notification per condition, so repeated checks (refreshes, retries, two tabs)
-- can't show the same warning twice: a second insert fails with a unique violation.
create unique index if not exists notifications_one_open_per_key
  on public.notifications (user_id, dedupe_key) where resolved_at is null;
-- A meal reminder is made at most once per slot per local day, even after it's resolved.
create unique index if not exists notifications_reminder_once
  on public.notifications (user_id, dedupe_key) where kind = 'meal_reminder';

-- Owner only. Students read and add their own (the API adds them with the student's own
-- user-scoped client); they can change only the read/dismissed/resolved times and the text (the
-- API refreshes an open warning's numbers). No deletes.
alter table public.notifications enable row level security;
revoke all on public.notifications from anon;
revoke update, delete on public.notifications from authenticated;
grant select, insert on public.notifications to authenticated;
grant update (title, body, read_at, dismissed_at, resolved_at) on public.notifications to authenticated;

drop policy if exists "Users read own notifications" on public.notifications;
create policy "Users read own notifications" on public.notifications
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users add own notifications" on public.notifications;
create policy "Users add own notifications" on public.notifications
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications" on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
