-- Sprint 5: remove a meal logged by mistake, refunding exactly the Dining Dollars it charged, once.
--
-- Before this migration an AFTER INSERT trigger took `price` off the balance (floored at 0) at any
-- location, and an AFTER DELETE trigger added the full `price` back. That over-refunded charges that
-- had been capped at the balance, refunded meals from locations that don't take Dining Dollars,
-- and a hard delete erased the only record of the charge.
--
-- Now:
-- * meal_logs.dining_dollars_charged records what was actually taken off the balance:
--   least(price, balance), and only at a location that accepts Dining Dollars (0 otherwise).
--   NULL means the log is older than this migration and its charge is unknown; it is never refunded.
-- * Deleting is a soft delete (meal_logs.deleted_at) through public.delete_meal_log(), which marks
--   the log and refunds in one transaction. Only the call that marks the row refunds, so retries,
--   double clicks and concurrent deletes refund at most once.
-- * profiles.dining_dollars_set_at is when the student last typed their balance (Profile, onboarding).
--   A log charged before that is removed without a refund: the typed balance is taken as correct,
--   so a refund can never lift the balance above what it was before the charge.
-- * Students can no longer UPDATE or DELETE meal_logs rows directly; the charge columns are set by
--   the trigger, whatever the client sends.
--
-- Non-destructive: no rows are deleted and no column is dropped. Existing logs keep counting;
-- their dining_dollars_charged stays NULL.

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

-- Students read and add their own logs; changing or removing one goes through delete_meal_log.
revoke update, delete on public.meal_logs from anon, authenticated;
drop policy if exists "Users manage own meal logs" on public.meal_logs;
drop policy if exists "Users read own meal logs" on public.meal_logs;
create policy "Users read own meal logs" on public.meal_logs
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users add own meal logs" on public.meal_logs;
create policy "Users add own meal logs" on public.meal_logs
  for insert to authenticated with check ((select auth.uid()) = user_id);
