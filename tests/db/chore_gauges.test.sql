-- Chore gauges: seeded per household, logging learns the rhythm, undo restores, households are separate.
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'harsh@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'prerna@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.com');
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
create temp table t_tok (token text);
create temp table t_log (id uuid);
grant all on t_tok, t_log to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Harsh', 'teak');
insert into t_tok select public.create_invite();
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select public.accept_invite((select token from t_tok), 'Prerna', 'lotus');
reset role;

do $$ begin
  assert (select count(*) from public.chore_gauges) = 8, 'eight gauges seeded for the new household';
  assert (select interval_days from public.chore_gauges where key = 'laundry') = 7, 'laundry starts at a week';
end $$;

-- the first log follows the made-up halfway start: it doesn't learn
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.log_chore('laundry');
reset role;
do $$ begin
  assert (select interval_days from public.chore_gauges where key = 'laundry') = 7, 'first log does not learn';
end $$;
-- laundry last done 5 days ago; logging it now learns: 7 * 0.7 + 5 * 0.3 = 6.4
update public.chore_gauges set last_done_at = now() - interval '5 days' where key = 'laundry';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into t_log select public.log_chore('laundry');
reset role;
do $$ begin
  assert (select interval_days from public.chore_gauges where key = 'laundry') = 6.4, 'rhythm moved toward the real gap';
  assert (select last_done_at > now() - interval '1 minute' from public.chore_gauges where key = 'laundry'), 'just done';
end $$;

-- Prerna sees it, and undoes the mis-tap: back exactly as it was
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
do $$ begin
  assert (select count(*) from public.chore_gauge_logs) = 2, 'Prerna sees the logs';
end $$;
select public.undo_chore_log((select id from t_log));
reset role;
do $$ begin
  assert (select interval_days from public.chore_gauges where key = 'laundry') = 7, 'undo restores the rhythm';
  assert (select last_done_at < now() - interval '4 days' from public.chore_gauges where key = 'laundry'), 'undo restores the date';
end $$;

-- a trip away (20 days, more than 2.5x) doesn't change the rhythm; a double tap doesn't either
update public.chore_gauges set last_done_at = now() - interval '20 days' where key = 'laundry';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.log_chore('laundry');
select public.log_chore('laundry');
reset role;
do $$ begin
  assert (select interval_days from public.chore_gauges where key = 'laundry') = 7, 'outliers ignored';
end $$;

-- no direct writes; strangers see nothing and can't log
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  update public.chore_gauges set interval_days = 1;
  raise exception 'should have failed';
exception when insufficient_privilege then null;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
do $$ begin
  assert (select count(*) from public.chore_gauges) = 0, 'a stranger sees nothing';
  perform public.log_chore('laundry');
  raise exception 'should have failed';
exception when insufficient_privilege then null;
end $$;
reset role;
\i supabase/migrations/20261210000000_chore_gauges.sql
\i supabase/migrations/20261211000000_chore_first_log.sql
select 'chore gauges tests passed' as result;
