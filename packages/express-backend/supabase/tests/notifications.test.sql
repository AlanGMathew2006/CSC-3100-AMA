-- Tests for migrations/20261209000000_notifications.sql: notification ownership (RLS and column
-- grants), duplicate suppression by the unique indexes, and the meal reminder setting checks. Runs
-- in one transaction that is rolled back, so it leaves no data behind. Every check is an assert:
-- the first failure stops the script. Run it only against a local or throwaway database (see
-- "Testing the notifications SQL" in TESTING.md), never production.
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000aa', 'na@example.test'),
  ('00000000-0000-0000-0000-0000000000bb', 'nb@example.test');
insert into public.profiles (id, dining_dollars_balance, onboarding_completed) values
  ('00000000-0000-0000-0000-0000000000aa', 100, true),
  ('00000000-0000-0000-0000-0000000000bb', 100, true);
-- Student B's warning, made as the owner.
insert into public.notifications (id, user_id, kind, dedupe_key, title, body, action) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000bb',
   'budget_pace', 'budget_pace', 'B warning', 'B body', 'budget');

-- Acts as student A from here on, as the API's user-scoped client does.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated"}', true);
set local role authenticated;

create function pg_temp.add(p_key text, p_kind text default 'meal_reminder') returns uuid language sql as $$
  insert into public.notifications (user_id, kind, dedupe_key, title, body, action)
  values ('00000000-0000-0000-0000-0000000000aa', p_kind, p_key, 'Title', 'Body', 'log_meal')
  returning id
$$;

-- 1. A adds and reads their own; B's is invisible and can't be changed.
do $$
declare v_count int;
begin
  perform pg_temp.add('meal_reminder:lunch:2027-04-26');
  assert (select count(*) from public.notifications) = 1, 'A sees only their own';
  update public.notifications set dismissed_at = now() where id = '00000000-0000-0000-0000-0000000000b1';
  get diagnostics v_count = row_count;
  assert v_count = 0, 'cannot dismiss B''s';
end $$;

-- 2. A can't add one for B.
do $$
begin
  insert into public.notifications (user_id, kind, dedupe_key, title, body)
  values ('00000000-0000-0000-0000-0000000000bb', 'budget_pace', 'budget_pace', 'Fake', 'Fake');
  assert false, 'insert for another student should fail';
exception when insufficient_privilege then null;
end $$;

-- 3. Only the read/dismissed/resolved times and the text can change; no deletes.
do $$
begin
  update public.notifications set user_id = '00000000-0000-0000-0000-0000000000bb';
  assert false, 'changing the owner should fail';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  update public.notifications set kind = 'budget_pace';
  assert false, 'changing the kind should fail';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  delete from public.notifications;
  assert false, 'deleting should fail';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  update public.notifications set read_at = now(), body = 'Updated';
  assert (select read_at is not null and body = 'Updated' from public.notifications
          where dedupe_key = 'meal_reminder:lunch:2027-04-26'), 'marks read, refreshes text';
end $$;

-- 4. One open warning at a time; a new one after the old one is resolved.
do $$
declare v_first uuid := pg_temp.add('budget_pace', 'budget_pace');
begin
  begin
    perform pg_temp.add('budget_pace', 'budget_pace');
    assert false, 'a second open warning should fail';
  exception when unique_violation then null;
  end;
  -- Dismissed but unresolved still blocks a second one.
  update public.notifications set dismissed_at = now() where id = v_first;
  begin
    perform pg_temp.add('budget_pace', 'budget_pace');
    assert false, 'a dismissed open warning still blocks another';
  exception when unique_violation then null;
  end;
  update public.notifications set resolved_at = now() where id = v_first;
  perform pg_temp.add('budget_pace', 'budget_pace');
  assert (select count(*) from public.notifications where kind = 'budget_pace') = 2, 'recross makes a new one';
end $$;

-- 5. A meal reminder is made once per slot and day, even after it's resolved.
do $$
begin
  update public.notifications set resolved_at = now() where dedupe_key = 'meal_reminder:lunch:2027-04-26';
  begin
    perform pg_temp.add('meal_reminder:lunch:2027-04-26');
    assert false, 'the same day''s reminder should not be made twice';
  exception when unique_violation then null;
  end;
  perform pg_temp.add('meal_reminder:lunch:2027-04-27');
  perform pg_temp.add('meal_reminder:dinner:2027-04-26');
end $$;

-- 6. Unknown kinds and actions are refused.
do $$
begin
  insert into public.notifications (user_id, kind, dedupe_key, title, body)
  values ('00000000-0000-0000-0000-0000000000aa', 'promo', 'promo', 'Hi', 'Hi');
  assert false, 'unknown kind should fail';
exception when check_violation then null;
end $$;

-- 7. Reminder settings: real days, HH:MM times, in breakfast-lunch-dinner order.
insert into public.user_preferences (user_id) values ('00000000-0000-0000-0000-0000000000aa');
do $$
begin
  update public.user_preferences
  set meal_reminder_days = array['mon', 'fri'], breakfast_reminder = '08:00', lunch_reminder = '12:30', dinner_reminder = null;
  assert (select lunch_reminder = '12:30' from public.user_preferences), 'saves valid settings';
end $$;
do $$
declare v_bad text[][] := array[
  array['days', 'monday'], array['time', '24:00'], array['time', '7:00'], array['order', '07:00']
];
declare v_case text[];
begin
  foreach v_case slice 1 in array v_bad loop
    begin
      if v_case[1] = 'days' then
        update public.user_preferences set meal_reminder_days = array[v_case[2]];
      elsif v_case[1] = 'time' then
        update public.user_preferences set dinner_reminder = v_case[2];
      else
        update public.user_preferences set lunch_reminder = v_case[2]; -- before breakfast
      end if;
      assert false, format('%s %s should fail', v_case[1], v_case[2]);
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- 8. Signed out (anon): nothing.
reset role;
set local role anon;
do $$
begin
  perform count(*) from public.notifications;
  assert false, 'anon should not read notifications';
exception when insufficient_privilege then null;
end $$;

reset role;
select 'notifications: all checks passed' as result;
rollback;
