-- The fridge tablet: linking with a one-time code, what it can and can't see or change, who-did-it.
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'harsh@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'prerna@example.com'),
  ('00000000-0000-0000-0000-0000000000f1', null),   -- the tablet (anonymous)
  ('00000000-0000-0000-0000-0000000000f2', null),   -- a second tablet, later
  ('00000000-0000-0000-0000-0000000000c3', 'stranger@example.com');
create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, false);
  execute 'set role authenticated';
end $$;
create temp table t (k text primary key, v text);
grant all on t to authenticated;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_household('Harsh', 'teak');
reset role;

-- a code from Harsh's phone; a wrong code fails; the right one links the tablet
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into t values ('code', public.create_fridge_code());
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  perform public.redeem_fridge_code('000000x');
  raise exception 'should have failed';
exception when sqlstate 'P0001' then null;
end $$;
select public.redeem_fridge_code((select v from t where k = 'code'));
do $$ begin
  assert public.is_fridge(), 'the tablet is the fridge';
  perform public.redeem_fridge_code((select v from t where k = 'code'));
  raise exception 'should have failed';
exception when sqlstate 'P0001' then null;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.fridge_links) = 0, 'the code is used up';
  assert (select role from public.members where user_id = '00000000-0000-0000-0000-0000000000f1') = 'fridge';
end $$;

-- the fridge doesn't take Prerna's place: inviting still works
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into t values ('invite', public.create_invite());
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
select public.accept_invite((select v from t where k = 'invite'), 'Prerna', 'lotus');
reset role;

-- some data in every room, from Harsh
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.date_ideas (household_id, title) values (public.my_household_id(), 'Skating');
insert into public.trips (household_id, title, starts_on, ends_on) values (public.my_household_id(), 'Montréal', '2027-01-10', '2027-01-12');
insert into public.trip_days (household_id, trip_id, day_date, title) select household_id, id, starts_on, 'Old Port' from public.trips;
insert into public.gift_ideas (household_id, title, for_member_id) values (public.my_household_id(), 'Pottery class', (select id from public.members where display_name = 'Prerna'));
insert into public.tasks (household_id, title, visibility) values (public.my_household_id(), 'Shared task', 'shared'), (public.my_household_id(), 'Secret', 'personal');
insert into public.shopping_items (household_id, name, store) values (public.my_household_id(), 'Milk', 'Any store');
reset role;
insert into public.vault_items (household_id, section, label) select id, 'wifi', 'Wi-Fi' from public.households;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
do $$ begin
  -- allowed rooms
  assert (select count(*) from public.shopping_items) = 1, 'kitchen: shopping list';
  assert (select count(*) from public.tasks) = 1, 'office: shared tasks only';
  assert (select count(*) from public.chore_gauges) = 8, 'wash area: chores';
  assert (select count(*) from public.trips) = 1, 'the trip list (for the living room)';
  -- hidden rooms and private things
  assert (select count(*) from public.date_ideas) = 0, 'no date ideas';
  assert (select count(*) from public.activity_log where entity_type = 'date_ideas') = 0, 'no date lines in the feed';
  assert (select count(*) from public.activity_log) > 0, 'the rest of the feed';
  assert (select count(*) from public.trip_days) = 0, 'no trip details';
  assert (select count(*) from public.vault_items) = 0, 'no vault';
  assert (select count(*) from public.gift_ideas) = 0, 'no gift ideas';
  assert (select count(*) from public.invites) = 0, 'no invites';
end $$;
-- changes it may not make
do $$ begin
  insert into public.date_ideas (household_id, title) values (public.my_household_id(), 'x');
  raise exception 'should have failed';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  insert into public.tasks (household_id, title, visibility) values (public.my_household_id(), 'mine', 'personal');
  raise exception 'should have failed';
exception when insufficient_privilege then null;
end $$;
update public.trips set title = 'changed';
update public.household_settings set nameplate = 'Fridge was here';
do $$ begin
  perform public.create_invite();
  raise exception 'should have failed';
exception when sqlstate 'P0001' then null;
end $$;
do $$ begin
  perform public.create_fridge_code();
  raise exception 'should have failed';
exception when insufficient_privilege then null;
end $$;
-- things it may do, crediting a person
select public.set_wall_photos(jsonb_build_array(jsonb_build_object('path', public.my_household_id()::text || '/photos/a.webp')));
select public.log_chore('laundry', (select id from public.members where display_name = 'Prerna'));
update public.tasks set completed_at = now(), completed_by = (select id from public.members where display_name = 'Prerna') where title = 'Shared task';
insert into public.shopping_items (household_id, name, store) values (public.my_household_id(), 'Eggs', 'Any store');
do $$ begin
  perform public.set_wall_photos('[{"path": "someone-else/photos/x.webp"}]');
  raise exception 'should have failed';
exception when sqlstate '22023' then null;
end $$;
reset role;
do $$ begin
  assert (select title from public.trips) = 'Montréal', 'trips unchanged';
  assert (select nameplate from public.household_settings) is null, 'nameplate unchanged';
  assert (select jsonb_array_length(wall_photos) from public.household_settings) = 1, 'the fridge can fill the photo wall';
  assert (select m.display_name from public.chore_gauges g join public.members m on m.id = g.last_done_by where g.key = 'laundry') = 'Prerna', 'chore credited to Prerna';
  assert (select m.display_name from public.tasks t2 join public.members m on m.id = t2.completed_by where t2.title = 'Shared task') = 'Prerna', 'task credited to Prerna';
  assert (select m.display_name from public.activity_log a join public.members m on m.id = a.actor_id where a.verb = 'task.done') = 'Prerna', 'feed credits Prerna';
end $$;

-- a phone can't credit someone else
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.log_chore('dishes', (select id from public.members where display_name = 'Prerna'));
reset role;
do $$ begin
  assert (select m.display_name from public.chore_gauges g join public.members m on m.id = g.last_done_by where g.key = 'dishes') = 'Harsh', 'phones log as themselves';
end $$;

-- a new tablet replaces the old one; removing it signs it out
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2');
insert into t values ('code2', public.create_fridge_code());
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
select public.redeem_fridge_code((select v from t where k = 'code2'));
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f1'), 'the old tablet is gone';
  assert (select count(*) from public.members where role = 'fridge') = 1;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.remove_fridge();
reset role;
do $$ begin
  assert (select count(*) from public.members where role = 'fridge') = 0, 'removed';
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000f2'), 'signed out';
end $$;

-- a stranger can't link without a code, and sees nothing
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
do $$ begin
  perform public.redeem_fridge_code('123456');
  raise exception 'should have failed';
exception when sqlstate 'P0001' then null;
end $$;
reset role;

-- an anonymous sign-in can't become a person (start a household or join one)
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000f3');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f3');
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
do $$ begin
  perform public.create_household('Sneaky', 'teak');
  raise exception 'should have failed';
exception when sqlstate 'P0001' then null;
end $$;
select set_config('request.jwt.claims', '', false);
reset role;
\i supabase/migrations/20261212000000_fridge_tablet.sql
select 'fridge tests passed' as result;
