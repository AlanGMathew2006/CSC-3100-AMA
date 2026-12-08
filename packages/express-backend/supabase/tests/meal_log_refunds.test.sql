-- Tests for migrations/20261207000000_meal_log_refunds.sql: charging, deleting and refunding meal
-- logs. Runs in one transaction that is rolled back, so it leaves no data behind. Every check is an
-- assert: the first failure stops the script with an error. Run it only against a local or
-- throwaway database (see "Testing the meal-log refund SQL" in TESTING.md), never production.
\set ON_ERROR_STOP on
begin;

-- Two students, a location that takes Dining Dollars and one that doesn't (made as the owner).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
insert into public.profiles (id, dining_dollars_balance, onboarding_completed) values
  ('00000000-0000-0000-0000-00000000000a', 20, true),
  ('00000000-0000-0000-0000-00000000000b', 10, true);
insert into public.dining_locations (id, name, accepts_dining_dollars) values
  ('00000000-0000-0000-0000-0000000000d1', 'Test DD Cafe', true),
  ('00000000-0000-0000-0000-0000000000c1', 'Test Cash Cart', false);

create temporary table t (key text primary key, id uuid);
grant all on t to authenticated;

-- Acts as student A from here on, as the API's user-scoped client does.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
set local role authenticated;

create function pg_temp.balance(p_user uuid) returns numeric language sql as $$
  select dining_dollars_balance from public.profiles where id = p_user
$$;
create function pg_temp.log(p_price numeric, p_location uuid) returns uuid language sql as $$
  insert into public.meal_logs (user_id, name, price, location_id, calories)
  values ('00000000-0000-0000-0000-00000000000a', 'Test meal', p_price, p_location, 500)
  returning id
$$;

-- 1. A Dining Dollars log charges its price and records it; a client-sent charge is ignored.
do $$
declare v_id uuid;
begin
  insert into public.meal_logs (user_id, name, price, location_id, dining_dollars_charged, deleted_at)
  values ('00000000-0000-0000-0000-00000000000a', 'Bowl', 9, '00000000-0000-0000-0000-0000000000d1', 100, now())
  returning id into v_id;
  insert into t values ('bowl', v_id);
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 11, 'charged 9 of 20';
  assert (select dining_dollars_charged from public.meal_logs where id = v_id) = 9, 'records 9';
  assert (select deleted_at from public.meal_logs where id = v_id) is null, 'not born deleted';
end $$;

-- 2. Owner deletes their own log: exact refund, the row stays (soft delete), a second delete
--    finds nothing and refunds nothing.
do $$
declare v_id uuid := pg_temp.log(4, '00000000-0000-0000-0000-0000000000d1');
begin
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 7, 'charged 4 of 11';
  assert public.delete_meal_log(v_id) = 4, 'refunds 4';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 11, 'back to 11';
  assert (select deleted_at from public.meal_logs where id = v_id) is not null, 'kept, marked deleted';
  assert public.delete_meal_log(v_id) is null, 'second delete finds nothing';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 11, 'no second refund';
end $$;

-- 3. A log at a location that doesn't take Dining Dollars never touches the balance.
do $$
declare v_id uuid := pg_temp.log(5, '00000000-0000-0000-0000-0000000000c1');
begin
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 11, 'cash log not charged';
  assert (select dining_dollars_charged from public.meal_logs where id = v_id) = 0, 'records 0';
  assert public.delete_meal_log(v_id) = 0, 'refunds 0';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 11, 'cash delete not refunded';
end $$;

-- 4. A log without a location isn't charged either.
do $$
declare v_id uuid := pg_temp.log(6, null);
begin
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 11, 'no-location log not charged';
  assert public.delete_meal_log(v_id) = 0, 'refunds 0';
end $$;

-- 5. Typing a balance on Profile is a checkpoint: the $9 bowl was charged before it, so removing
--    it doesn't refund (the typed $3 is the real balance). A capped charge refunds only what it took.
do $$
declare v_id uuid;
begin
  update public.profiles set dining_dollars_balance = 3 where id = '00000000-0000-0000-0000-00000000000a';
  v_id := pg_temp.log(9, '00000000-0000-0000-0000-0000000000d1');
  assert (select dining_dollars_charged from public.meal_logs where id = v_id) = 3, 'capped at 3';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 0, 'balance 0, not negative';
  assert public.delete_meal_log(v_id) = 3, 'refunds the 3 taken, not the 9 price';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 3, 'back to the pre-charge 3';
  assert public.delete_meal_log((select id from t where key = 'bowl')) = 0, 'charged before the edit';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 3, 'typed balance kept';
end $$;

-- 6. Refunding one log while a later one is still logged can't exceed the pre-charge balance.
do $$
declare v_first uuid; v_second uuid;
begin
  v_first := pg_temp.log(2, '00000000-0000-0000-0000-0000000000d1');
  v_second := pg_temp.log(1, '00000000-0000-0000-0000-0000000000d1');
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 0, '3 - 2 - 1';
  assert public.delete_meal_log(v_first) = 2, 'refunds 2';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 2, '2 <= 3 before the first charge';
end $$;

-- 7. A failed insert rolls its charge back (the charge is in the same statement).
do $$
begin
  begin
    insert into public.meal_logs (user_id, name, price, location_id, meal_id)
    values ('00000000-0000-0000-0000-00000000000a', 'Ghost', 1, '00000000-0000-0000-0000-0000000000d1',
            '00000000-0000-0000-0000-0000000000ff');
    assert false, 'unknown meal_id should fail';
  exception when foreign_key_violation then null;
  end;
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 2, 'failed insert charged nothing';
end $$;

-- 8. Logs from before the migration (charge unknown) are removed without a refund.
reset role;
do $$
declare v_id uuid;
begin
  insert into public.meal_logs (user_id, name, price, location_id)
  values ('00000000-0000-0000-0000-00000000000a', 'Old log', 2, '00000000-0000-0000-0000-0000000000d1')
  returning id into v_id;
  update public.meal_logs set dining_dollars_charged = null, charged_at = null where id = v_id;
  update public.profiles set dining_dollars_balance = 2 where id = '00000000-0000-0000-0000-00000000000a';
  insert into t values ('legacy', v_id);
end $$;
set local role authenticated;
do $$
begin
  assert public.delete_meal_log((select id from t where key = 'legacy')) = 0, 'unknown charge: no refund';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 2, 'balance unchanged';
end $$;

-- 9. Ownership: B can't delete, change or charge to A's logs, and sees none of them.
do $$
declare v_a uuid := pg_temp.log(1, '00000000-0000-0000-0000-0000000000d1');
begin
  insert into t values ('a_log', v_a);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}', true);
do $$
declare v_a uuid := (select id from t where key = 'a_log');
begin
  assert public.delete_meal_log(v_a) is null, 'B cannot delete A''s log';
  assert not exists (select 1 from public.meal_logs where user_id = '00000000-0000-0000-0000-00000000000a'),
    'B sees none of A''s logs';
  begin
    update public.meal_logs set price = 0 where id = v_a;
    assert false, 'direct update should be refused';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.meal_logs where id = v_a;
    assert false, 'direct delete should be refused';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.meal_logs (user_id, name, price, location_id)
    values ('00000000-0000-0000-0000-00000000000a', 'Forged', 1, '00000000-0000-0000-0000-0000000000d1');
    assert false, 'insert for another user should be refused';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare v_a uuid := (select id from t where key = 'a_log');
begin
  assert (select deleted_at from public.meal_logs where id = v_a) is null, 'A''s log untouched';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 1, 'A only paid their own 1';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000b') = 10, 'B untouched';
end $$;

-- 10. Without a signed-in user the function refuses, and nothing changes.
select set_config('request.jwt.claims', '', true);
set local role authenticated;
do $$
begin
  begin
    perform public.delete_meal_log((select id from t where key = 'a_log'));
    assert false, 'anonymous delete should fail';
  exception when raise_exception then null;
  end;
end $$;
reset role;
do $$
begin
  assert (select deleted_at from public.meal_logs where id = (select id from t where key = 'a_log')) is null,
    'still there';
  assert pg_temp.balance('00000000-0000-0000-0000-00000000000a') = 1, 'still 1';
end $$;

select 'meal_log_refunds: all checks passed' as result;
rollback;
