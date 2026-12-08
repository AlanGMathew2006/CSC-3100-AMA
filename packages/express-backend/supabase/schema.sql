-- PolyProvision database schema (Supabase / Postgres)
-- Run in the Supabase SQL editor, or place in supabase/migrations/ for the CLI.
-- Matches the data model in CONTEXT.md.

-- ============ Profiles (extends auth.users) ============
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  dining_dollars_balance numeric(10, 2) not null default 0 check (dining_dollars_balance >= 0),
  daily_spending_target numeric(10, 2) check (daily_spending_target >= 0),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ User goals (nutrition targets) ============
create table if not exists public.user_goals (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  calories integer check (calories >= 0),
  protein_g integer check (protein_g >= 0),
  carbs_g integer check (carbs_g >= 0),
  fat_g integer check (fat_g >= 0),
  fiber_g integer check (fiber_g >= 0), -- optional
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============ User preferences ============
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  dietary_restrictions text[] not null default '{}', -- e.g. vegan, gluten-free
  allergens text[] not null default '{}',
  cuisine_preferences text[] not null default '{}',
  preferred_location_ids uuid[] not null default '{}',
  excluded_foods text[] not null default '{}',
  nutrition_priorities text[] not null default '{}',
  budget_alerts_enabled boolean not null default true,
  theme text not null default 'light' check (theme in ('light', 'dark')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_preferences
  add column if not exists nutrition_priorities text[] not null default '{}',
  add column if not exists budget_alerts_enabled boolean not null default true,
  add column if not exists theme text not null default 'light'
    check (theme in ('light', 'dark'));

-- ============ Dining locations ============
create table if not exists public.dining_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  accepts_dining_dollars boolean not null default true,
  -- e.g. {"mon": [{"open": "07:00", "close": "20:00"}], "tue": [...]}
  hours jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ============ Meals (canonical nutrition / allergen info) ============
create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  cuisine text,
  calories integer check (calories >= 0),
  protein_g numeric(6, 1) check (protein_g >= 0),
  carbs_g numeric(6, 1) check (carbs_g >= 0),
  fat_g numeric(6, 1) check (fat_g >= 0),
  fiber_g numeric(6, 1) check (fiber_g >= 0),
  allergens text[] not null default '{}',
  tags text[] not null default '{}', -- e.g. vegan, gluten-free
  created_at timestamptz not null default now()
);

-- ============ Menu offerings (location-specific, per service date) ============
create table if not exists public.menu_offerings (
  id uuid primary key default gen_random_uuid(),
  meal_id uuid not null references public.meals (id) on delete cascade,
  location_id uuid not null references public.dining_locations (id) on delete cascade,
  price numeric(10, 2) not null check (price >= 0),
  available boolean not null default true,
  service_date date not null default current_date,
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (meal_id, location_id, service_date)
);
create index if not exists menu_offerings_location_date_idx on public.menu_offerings (location_id, service_date);
create index if not exists menu_offerings_meal_idx on public.menu_offerings (meal_id);

-- ============ Meal logs (price/nutrition snapshots) ============
create table if not exists public.meal_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  meal_id uuid references public.meals (id) on delete set null,
  location_id uuid references public.dining_locations (id) on delete set null,
  name text not null,
  location_name text,
  price numeric(10, 2) not null default 0 check (price >= 0),
  calories integer,
  protein_g numeric(6, 1),
  carbs_g numeric(6, 1),
  fat_g numeric(6, 1),
  fiber_g numeric(6, 1),
  eaten_at timestamptz not null default now()
);
create index if not exists meal_logs_user_date_idx on public.meal_logs (user_id, eaten_at desc);

-- ============ Saved meals (bookmarks) ============
create table if not exists public.saved_meals (
  user_id uuid not null references public.profiles (id) on delete cascade,
  meal_id uuid not null references public.meals (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, meal_id)
);

-- ============ Upgrade older installs (create table if not exists skips existing tables) ============
alter table public.profiles add column if not exists daily_spending_target numeric(10, 2) check (daily_spending_target >= 0);
alter table public.profiles add column if not exists onboarding_completed boolean not null default false;
alter table public.meal_logs add column if not exists location_id uuid references public.dining_locations (id) on delete set null;
alter table public.meal_logs add column if not exists location_name text;
alter table public.meal_logs add column if not exists fiber_g numeric(6, 1);
alter table public.meal_logs add column if not exists meal_id uuid references public.meals (id) on delete set null;

-- ============ updated_at trigger ============
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists user_goals_set_updated_at on public.user_goals;
create trigger user_goals_set_updated_at
  before update on public.user_goals
  for each row execute function public.set_updated_at();

drop trigger if exists user_preferences_set_updated_at on public.user_preferences;
create trigger user_preferences_set_updated_at
  before update on public.user_preferences
  for each row execute function public.set_updated_at();

-- ============ Menu import (Sprint 2, see migrations/20261019000000_menu_import.sql) ============
-- ============ Dining locations: one row per restaurant per campus spot ============
alter table public.dining_locations add column if not exists restaurant text;
alter table public.dining_locations add column if not exists campus_area text;
create unique index if not exists dining_locations_name_key on public.dining_locations (name);

-- ============ Meals: keep the restaurant/category and a stable id from the CSV ============
alter table public.meals add column if not exists source_id text;
alter table public.meals add column if not exists restaurant text;
alter table public.meals add column if not exists category text;
alter table public.meals add column if not exists serving text;
alter table public.meals add column if not exists meal_component text; -- 'base' / 'entree' for combo-built meals
alter table public.meals add column if not exists nutrition_source text;
alter table public.meals add column if not exists notes text;
create unique index if not exists meals_source_id_key on public.meals (source_id);

-- ============ Meals: allergen verification (Sprint 3, see migrations/20261030000000_meal_allergens_verified.sql) ============
alter table public.meals add column if not exists allergens_verified boolean not null default false;
alter table public.meals add column if not exists allergen_source text;

-- ============ Item serving windows (Sprint 3, see migrations/20261031000000_item_serving_windows.sql) ============
-- null = whenever the location is open; otherwise the dining_locations.hours format or "unknown".
alter table public.meals add column if not exists serving_windows jsonb;

-- ============ Meal roles (Sprint 3, see migrations/20261101000000_meal_roles.sql) ============
alter table public.meals add column if not exists meal_role text
  check (meal_role in ('main', 'side', 'drink', 'dessert', 'sauce'));

-- ============ Free with a meal (Sprint 4, see migrations/20261113000000_meal_free_with_meal.sql) ============
-- true for sauces, fortune cookies etc. that come free with a meal: no standalone price, shown as
-- "Free with a meal", never recommended on their own.
alter table public.meals add column if not exists free_with_meal boolean not null default false;

-- ============ Menu offerings: where the price came from ============
alter table public.menu_offerings add column if not exists price_source text;

-- ============ Combos (Panda bowls/plates, Taco Bell and Chick-fil-A meals) ============
create table if not exists public.menu_combos (
  id uuid primary key default gen_random_uuid(),
  source_id text not null unique,
  restaurant text not null,
  name text not null,
  description text,
  base_count integer check (base_count >= 0),
  entree_count integer check (entree_count >= 0),
  price numeric(10, 2) not null check (price >= 0),
  price_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists menu_combos_set_updated_at on public.menu_combos;
create trigger menu_combos_set_updated_at
  before update on public.menu_combos
  for each row execute function public.set_updated_at();

alter table public.menu_combos add column if not exists serving_windows jsonb;
alter table public.menu_combos add column if not exists contents jsonb;

alter table public.menu_combos enable row level security;
drop policy if exists "Authenticated read menu combos" on public.menu_combos;
create policy "Authenticated read menu combos" on public.menu_combos
  for select to authenticated using (true);

-- ============ Defer profile creation until onboarding ============
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ Complete onboarding and create the user's profile ============
create or replace function public.complete_onboarding(
  p_dining_dollars_balance numeric,
  p_daily_spending_target numeric,
  p_calories integer,
  p_protein_g integer,
  p_carbs_g integer,
  p_fat_g integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_display_name text;
begin
  if v_user_id is null then
    raise exception 'An authenticated user is required';
  end if;

  if p_dining_dollars_balance is null
    or p_daily_spending_target is null
    or p_calories is null
    or p_protein_g is null
    or p_carbs_g is null
    or p_fat_g is null
    or p_dining_dollars_balance < 0
    or p_daily_spending_target < 0
    or p_calories < 0
    or p_protein_g < 0
    or p_carbs_g < 0
    or p_fat_g < 0 then
    raise exception 'All onboarding values must be non-negative numbers';
  end if;

  select left(
    nullif(
      btrim(coalesce(
        u.raw_user_meta_data ->> 'display_name',
        u.raw_user_meta_data ->> 'full_name',
        u.raw_user_meta_data ->> 'name'
      )),
      ''
    ),
    80
  )
  into v_display_name
  from auth.users u
  where u.id = v_user_id;

  if not found then
    raise exception 'Authenticated user was not found';
  end if;

  insert into public.profiles (
    id,
    display_name,
    dining_dollars_balance,
    daily_spending_target,
    onboarding_completed
  )
  values (
    v_user_id,
    v_display_name,
    p_dining_dollars_balance,
    p_daily_spending_target,
    true
  )
  on conflict (id) do update set
    display_name = coalesce(public.profiles.display_name, excluded.display_name),
    dining_dollars_balance = excluded.dining_dollars_balance,
    daily_spending_target = excluded.daily_spending_target,
    onboarding_completed = true;

  insert into public.user_goals (
    user_id,
    calories,
    protein_g,
    carbs_g,
    fat_g
  )
  values (
    v_user_id,
    p_calories,
    p_protein_g,
    p_carbs_g,
    p_fat_g
  )
  on conflict (user_id) do update set
    calories = excluded.calories,
    protein_g = excluded.protein_g,
    carbs_g = excluded.carbs_g,
    fat_g = excluded.fat_g;
end;
$$;

revoke execute on function public.complete_onboarding(numeric, numeric, integer, integer, integer, integer)
  from public, anon;
grant execute on function public.complete_onboarding(numeric, numeric, integer, integer, integer, integer)
  to authenticated;

-- The Dining Dollars period (see migrations/20261208000000_budget_period.sql): a term id or
-- "custom" plus the student's saved dates, all optional. Onboarding saves it with the rest.
alter table public.profiles
  add column if not exists budget_term_id text,
  add column if not exists budget_start_date date,
  add column if not exists budget_end_date date;

alter table public.profiles drop constraint if exists profiles_budget_period_check;
alter table public.profiles add constraint profiles_budget_period_check check (
  (budget_term_id is null and budget_start_date is null and budget_end_date is null)
  or (
    -- Spelled out: a CHECK passes when it comes out NULL, so a partial period would slip through.
    budget_term_id is not null and budget_start_date is not null and budget_end_date is not null
    and budget_term_id ~ '^[a-z0-9-]{1,40}$'
    and budget_start_date between date '2025-01-01' and date '2035-12-31'
    and budget_end_date between date '2025-01-01' and date '2035-12-31'
    and budget_start_date <= budget_end_date
    and budget_end_date - budget_start_date <= 366
  )
);

drop function if exists public.complete_onboarding_with_preferences(
  numeric, numeric, integer, integer, integer, integer, text[], text[], uuid[]
);

create or replace function public.complete_onboarding_with_preferences(
  p_dining_dollars_balance numeric,
  p_daily_spending_target numeric,
  p_calories integer,
  p_protein_g integer,
  p_carbs_g integer,
  p_fat_g integer,
  p_nutrition_priorities text[],
  p_dietary_restrictions text[],
  p_preferred_location_ids uuid[],
  p_budget_term_id text default null,
  p_budget_start_date date default null,
  p_budget_end_date date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'An authenticated user is required';
  end if;

  perform public.complete_onboarding(
    p_dining_dollars_balance,
    p_daily_spending_target,
    p_calories,
    p_protein_g,
    p_carbs_g,
    p_fat_g
  );

  -- Only the caller's own profile; the check constraint rejects a bad or partial period.
  update public.profiles set
    budget_term_id = p_budget_term_id,
    budget_start_date = p_budget_start_date,
    budget_end_date = p_budget_end_date
  where id = v_user_id;

  insert into public.user_preferences (
    user_id,
    nutrition_priorities,
    dietary_restrictions,
    preferred_location_ids
  )
  values (
    v_user_id,
    coalesce(p_nutrition_priorities, '{}'),
    coalesce(p_dietary_restrictions, '{}'),
    coalesce(p_preferred_location_ids, '{}')
  )
  on conflict (user_id) do update set
    nutrition_priorities = excluded.nutrition_priorities,
    dietary_restrictions = excluded.dietary_restrictions,
    preferred_location_ids = excluded.preferred_location_ids;
end;
$$;

revoke execute on function public.complete_onboarding_with_preferences(
  numeric, numeric, integer, integer, integer, integer, text[], text[], uuid[], text, date, date
) from public, anon;
grant execute on function public.complete_onboarding_with_preferences(
  numeric, numeric, integer, integer, integer, integer, text[], text[], uuid[], text, date, date
) to authenticated;

-- ============ Dining Dollar charges and refunds for meal logs ============
-- See migrations/20261207000000_meal_log_refunds.sql for why. dining_dollars_charged is what a log
-- took off the balance (NULL: logged before that migration, never refunded); deleted_at marks a
-- log removed through delete_meal_log(), which refunds the charge once.
alter table public.meal_logs
  add column if not exists dining_dollars_charged numeric(10, 2)
    check (dining_dollars_charged >= 0),
  add column if not exists charged_at timestamptz,
  add column if not exists deleted_at timestamptz;

alter table public.profiles
  add column if not exists dining_dollars_set_at timestamptz not null default now();

-- The balance functions below set this flag while they change the balance, so the trigger can tell
-- their updates from a student typing a new balance. It is transaction-local and PostgREST clients
-- cannot call set_config.
create or replace function public.track_dining_dollars_set_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('polyprovision.balance_update', true), '') <> 'on'
    and (tg_op = 'INSERT' or new.dining_dollars_balance is distinct from old.dining_dollars_balance)
  then
    new.dining_dollars_set_at := clock_timestamp();
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_track_dining_dollars_set_at on public.profiles;
create trigger profiles_track_dining_dollars_set_at
  before insert or update on public.profiles
  for each row execute function public.track_dining_dollars_set_at();

-- Charges a new log. Runs before the insert, in the same transaction: if the insert fails, the
-- balance change rolls back with it. The profile row is locked so concurrent logs see each other.
create or replace function public.charge_meal_log()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_accepts boolean;
  v_balance numeric;
begin
  new.charged_at := clock_timestamp();
  new.deleted_at := null;
  new.dining_dollars_charged := 0;

  select l.accepts_dining_dollars into v_accepts
    from public.dining_locations l where l.id = new.location_id;

  if coalesce(v_accepts, false) and new.price > 0 then
    select p.dining_dollars_balance into v_balance
      from public.profiles p where p.id = new.user_id for update;
    if found then
      new.dining_dollars_charged := least(new.price, v_balance);
      if new.dining_dollars_charged > 0 then
        perform set_config('polyprovision.balance_update', 'on', true);
        update public.profiles
          set dining_dollars_balance = dining_dollars_balance - new.dining_dollars_charged
          where id = new.user_id;
        perform set_config('polyprovision.balance_update', 'off', true);
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Replace the old price-based trigger (it also refunded on hard deletes).
drop trigger if exists meal_logs_apply_balance on public.meal_logs;
drop function if exists public.apply_meal_log_to_balance();

drop trigger if exists meal_logs_charge on public.meal_logs;
create trigger meal_logs_charge
  before insert on public.meal_logs
  for each row execute function public.charge_meal_log();

-- Soft-deletes one of the caller's logs and refunds what it charged. Returns the amount refunded
-- (0 when nothing was charged, the charge is unknown, or the balance was typed after the charge),
-- or NULL when the caller has no such log that isn't already deleted. One statement marks the row,
-- so a second or concurrent call finds nothing to mark and refunds nothing.
create or replace function public.delete_meal_log(p_log_id uuid)
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_charged numeric;
  v_charged_at timestamptz;
  v_set_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'An authenticated user is required';
  end if;

  update public.meal_logs
    set deleted_at = clock_timestamp()
    where id = p_log_id and user_id = v_user_id and deleted_at is null
    returning dining_dollars_charged, charged_at into v_charged, v_charged_at;
  if not found then
    return null;
  end if;

  if coalesce(v_charged, 0) <= 0 or v_charged_at is null then
    return 0;
  end if;

  select p.dining_dollars_set_at into v_set_at
    from public.profiles p where p.id = v_user_id for update;
  if not found or v_charged_at <= v_set_at then
    return 0;
  end if;

  perform set_config('polyprovision.balance_update', 'on', true);
  update public.profiles
    set dining_dollars_balance = dining_dollars_balance + v_charged
    where id = v_user_id;
  perform set_config('polyprovision.balance_update', 'off', true);
  return v_charged;
end;
$$;

revoke execute on function public.delete_meal_log(uuid) from public, anon;
grant execute on function public.delete_meal_log(uuid) to authenticated;

-- ============ Row Level Security ============
alter table public.profiles enable row level security;
alter table public.user_goals enable row level security;
alter table public.user_preferences enable row level security;
alter table public.dining_locations enable row level security;
alter table public.meals enable row level security;
alter table public.menu_offerings enable row level security;
alter table public.meal_logs enable row level security;
alter table public.saved_meals enable row level security;

revoke all on public.profiles from anon;
grant select, update on public.profiles to authenticated;

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "Users manage own goals" on public.user_goals;
create policy "Users manage own goals" on public.user_goals
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own preferences" on public.user_preferences;
create policy "Users manage own preferences" on public.user_preferences
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Menu data is read-only for clients; writes come from a protected server-side sync job
-- using the service role (which bypasses RLS).
drop policy if exists "Authenticated read locations" on public.dining_locations;
create policy "Authenticated read locations" on public.dining_locations
  for select to authenticated using (true);
drop policy if exists "Authenticated read meals" on public.meals;
create policy "Authenticated read meals" on public.meals
  for select to authenticated using (true);
drop policy if exists "Authenticated read menu offerings" on public.menu_offerings;
create policy "Authenticated read menu offerings" on public.menu_offerings
  for select to authenticated using (true);

-- Students read and add their own logs; changing or removing one goes through delete_meal_log.
revoke update, delete on public.meal_logs from anon, authenticated;
drop policy if exists "Users manage own meal logs" on public.meal_logs;
drop policy if exists "Users read own meal logs" on public.meal_logs;
create policy "Users read own meal logs" on public.meal_logs
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users add own meal logs" on public.meal_logs;
create policy "Users add own meal logs" on public.meal_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage own saved meals" on public.saved_meals;
create policy "Users manage own saved meals" on public.saved_meals
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============ In-app notifications (migrations/20261209000000_notifications.sql) ============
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
