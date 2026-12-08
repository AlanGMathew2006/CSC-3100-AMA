-- Sprint 5: the student's Dining Dollars period, used to suggest a daily budget.
--
-- profiles.budget_term_id is a Cal Poly term id from packages/shared/src/budget-period.ts (e.g.
-- "spring-2027") or "custom"; budget_start_date and budget_end_date are the dates the student saved,
-- which may differ from the term's official dates and are never rewritten from the app's term list.
-- All three are optional (null until chosen) and set together. The suggested daily budget is worked
-- out in the app from these dates and the tracked balance; it is never saved over
-- daily_spending_target, which stays the student's own number.
--
-- complete_onboarding_with_preferences gets three optional parameters so onboarding saves the
-- period in the same transaction. They default to null, so callers that don't send them keep
-- working; the old 9-parameter version is dropped first so PostgREST has one function to call.
--
-- Non-destructive: adds nullable columns and replaces a function; no data is changed.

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
