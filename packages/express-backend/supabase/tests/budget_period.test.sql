-- Tests for migrations/20261208000000_budget_period.sql: saving the Dining Dollars period during
-- onboarding and on Profile. Runs in one transaction that is rolled back; the first failed assert
-- stops it. Run only against a local or throwaway database (see TESTING.md), never production.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'b@example.test');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

-- 1. Onboarding saves the period with the plan, in the same call.
do $$
begin
  perform public.complete_onboarding_with_preferences(
    605, 25, 2000, 100, 250, 70, '{}', '{}', '{}', 'spring-2027', '2027-01-25', '2027-05-14'
  );
  assert (select (budget_term_id, budget_start_date, budget_end_date) = ('spring-2027', date '2027-01-25', date '2027-05-14')
          from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'period saved';
  assert (select daily_spending_target from public.profiles
          where id = '00000000-0000-0000-0000-0000000000a1') = 25, 'target is the student''s own';
end $$;

-- 2. Callers that don't send the period (the old 9 arguments) still work; no period is saved.
do $$
begin
  perform public.complete_onboarding_with_preferences(605, 25, 2000, 100, 250, 70, '{}', '{}', '{}');
  assert (select budget_term_id is null and budget_start_date is null and budget_end_date is null
          from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'no period';
end $$;

-- 3. The student edits their own period on Profile; bad or partial periods are refused.
do $$
begin
  update public.profiles
    set budget_term_id = 'custom', budget_start_date = '2027-01-04', budget_end_date = '2027-03-19'
    where id = '00000000-0000-0000-0000-0000000000a1';
  assert (select budget_term_id from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') = 'custom';

  begin
    update public.profiles set budget_start_date = '2027-04-01'
      where id = '00000000-0000-0000-0000-0000000000a1';
    assert false, 'reversed range should be refused';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set budget_end_date = null
      where id = '00000000-0000-0000-0000-0000000000a1';
    assert false, 'partial period should be refused';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set budget_start_date = '2024-01-01'
      where id = '00000000-0000-0000-0000-0000000000a1';
    assert false, 'out-of-range date should be refused';
  exception when check_violation then null;
  end;
  begin
    perform public.complete_onboarding_with_preferences(
      605, 25, 2000, 100, 250, 70, '{}', '{}', '{}', 'spring-2027', '2027-05-25', '2027-01-25'
    );
    assert false, 'onboarding with a reversed range should be refused';
  exception when check_violation then null;
  end;
  assert (select (budget_start_date, budget_end_date) = (date '2027-01-04', date '2027-03-19')
          from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'unchanged after refusals';
end $$;

-- 4. Another student can't change it (RLS: their update matches no row).
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
do $$
begin
  update public.profiles set budget_term_id = null, budget_start_date = null, budget_end_date = null
    where id = '00000000-0000-0000-0000-0000000000a1';
  assert not found, 'B updated nothing';
end $$;
reset role;
do $$
begin
  assert (select budget_term_id from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') = 'custom',
    'A''s period untouched';
end $$;

select 'budget_period: all checks passed' as result;
rollback;
