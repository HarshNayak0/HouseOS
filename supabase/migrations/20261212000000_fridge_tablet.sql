-- The fridge tablet: a third kind of member that isn't a person. It signs in anonymously and links to
-- the household with a one-time 6-digit code from one of your phones. It can use the Office, Living
-- room, Wash area and Kitchen only: the database refuses it everything from the Bedroom (dates), the
-- Backyard (trip details, packing), the Closet (vault), gift ideas, and anything account-related.
-- It may read the trip list (name and dates) so the living room can say "Montréal in 12 days".
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- the role
-- ---------------------------------------------------------------------------
do $$
declare c text;
begin
  select conname into c from pg_constraint
    where conrelid = 'public.members'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%role%owner%partner%'
      and pg_get_constraintdef(oid) not like '%fridge%';
  if c is not null then
    execute format('alter table public.members drop constraint %I', c);
    alter table public.members add constraint members_role_check check (role in ('owner', 'partner', 'fridge'));
  end if;
end $$;

-- two people per household, plus at most one fridge tablet
create or replace function public.enforce_two_members()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- an anonymous sign-in (how the fridge tablet signs in) can only ever be a fridge, never a person
  if new.role <> 'fridge' and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with Google to join a household' using errcode = 'P0001';
  end if;
  if new.role = 'fridge' then
    if exists (select 1 from public.members where household_id = new.household_id and role = 'fridge' and deleted_at is null) then
      raise exception 'This household already has a fridge tablet' using errcode = 'P0001';
    end if;
  elsif (select count(*) from public.members where household_id = new.household_id and role <> 'fridge' and deleted_at is null) >= 2 then
    raise exception 'This household already has two members' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

/** Is the caller the fridge tablet? (One indexed lookup; policies call it once per statement.) */
create or replace function public.is_fridge()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.members where user_id = auth.uid() and role = 'fridge' and deleted_at is null)
$$;
grant execute on function public.is_fridge() to authenticated;

-- ---------------------------------------------------------------------------
-- what the fridge may not touch (restrictive policies: they narrow the existing ones)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    -- bedroom
    'date_ideas', 'date_memories', 'date_ratings',
    -- backyard, beyond the trip list
    'trip_days', 'trip_bookings', 'trip_expenses', 'packing_items', 'packing_profiles', 'packing_templates', 'trip_ideas',
    -- closet
    'vault_items', 'vault_pins', 'vault_secrets', 'vault_sessions', 'vault_challenges', 'webauthn_credentials',
    -- surprises, and account things
    'gift_ideas', 'invites', 'notification_prefs', 'push_subscriptions', 'calendar_accounts', 'store_visits',
    'digest_log', 'task_nudge_log'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists fridge_none on public.%I', t);
      execute format('create policy fridge_none on public.%I as restrictive for all to authenticated using (not public.is_fridge()) with check (not public.is_fridge())', t);
    end if;
  end loop;
end $$;

-- trips: the list may be read (for "Montréal in 12 days"), never changed
drop policy if exists fridge_trips_insert on public.trips;
drop policy if exists fridge_trips_update on public.trips;
create policy fridge_trips_insert on public.trips as restrictive for insert to authenticated with check (not public.is_fridge());
create policy fridge_trips_update on public.trips as restrictive for update to authenticated using (not public.is_fridge());

-- the household's name and settings (nameplate, room names, photos, festivals) are changed from phones
drop policy if exists fridge_households_update on public.households;
drop policy if exists fridge_settings_update on public.household_settings;
create policy fridge_households_update on public.households as restrictive for update to authenticated using (not public.is_fridge());
-- (except the photo wall, which the fridge can fill: checked in set_wall_photos below)
create policy fridge_settings_update on public.household_settings as restrictive for update to authenticated using (not public.is_fridge());

-- the activity feed: no date-idea lines on the fridge ("planned a date: …" names the date)
drop policy if exists fridge_activity_read on public.activity_log;
create policy fridge_activity_read on public.activity_log as restrictive for select to authenticated
  using (not public.is_fridge() or entity_type is distinct from 'date_ideas');

-- a task finished on the fridge is credited in the feed to the person picked, not "Fridge"
create or replace function public.activity_credit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.verb = 'task.done' and public.is_fridge() then
    new.actor_id := coalesce((select completed_by from public.tasks where id = new.entity_id), new.actor_id);
  end if;
  return new;
end;
$$;
drop trigger if exists activity_credit on public.activity_log;
create trigger activity_credit before insert on public.activity_log for each row execute function public.activity_credit();

-- tasks: never private ones
drop policy if exists fridge_tasks_insert on public.tasks;
drop policy if exists fridge_tasks_update on public.tasks;
create policy fridge_tasks_insert on public.tasks as restrictive for insert to authenticated
  with check (not public.is_fridge() or visibility = 'shared');
create policy fridge_tasks_update on public.tasks as restrictive for update to authenticated
  using (not public.is_fridge() or visibility = 'shared') with check (not public.is_fridge() or visibility = 'shared');

-- files: the fridge sees only the wall photos (and may add photos for the wall); never tickets or memories
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "household files: fridge read" on storage.objects';
    execute 'drop policy if exists "household files: fridge upload" on storage.objects';
    execute 'drop policy if exists "household files: fridge delete" on storage.objects';
    execute $p$create policy "household files: fridge read" on storage.objects as restrictive for select to authenticated
      using (bucket_id <> 'household-files' or not public.is_fridge()
        or (storage.foldername(name))[2] = 'photos'
        or name in (select p ->> 'path' from public.household_settings s, jsonb_array_elements(s.wall_photos) p
                    where s.household_id = public.my_household_id()))$p$;
    execute $p$create policy "household files: fridge upload" on storage.objects as restrictive for insert to authenticated
      with check (bucket_id <> 'household-files' or not public.is_fridge() or (storage.foldername(name))[2] = 'photos')$p$;
    execute $p$create policy "household files: fridge delete" on storage.objects as restrictive for delete to authenticated
      using (bucket_id <> 'household-files' or not public.is_fridge())$p$;
  end if;
end $$;

/** The photo wall can be changed from the fridge too (only that column, only photo paths of this household). */
create or replace function public.set_wall_photos(p_photos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare hh uuid := public.my_household_id();
begin
  if hh is null then raise exception 'not in a household' using errcode = '42501'; end if;
  if jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) > 3 then raise exception 'bad photos' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_photos) p
             where p <> 'null'::jsonb and (p ->> 'path') not like hh::text || '/%') then
    raise exception 'bad photo path' using errcode = '22023';
  end if;
  update public.household_settings set wall_photos = p_photos where household_id = hh;
end;
$$;
revoke all on function public.set_wall_photos(jsonb) from public, anon;
grant execute on function public.set_wall_photos(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- linking: a one-time 6-digit code, valid 10 minutes
-- ---------------------------------------------------------------------------
create table if not exists public.fridge_links (
  household_id uuid primary key references public.households (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null default now() + interval '10 minutes',
  attempts smallint not null default 0,
  created_by uuid references auth.users (id) on delete set null default auth.uid()
);
alter table public.fridge_links enable row level security;
revoke all on public.fridge_links from anon, authenticated; -- only through the functions below
grant all on public.fridge_links to service_role;

/** From a phone: a fresh code for the fridge (replaces any earlier one). Returns the code. */
create or replace function public.create_fridge_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household_id();
  code text := lpad((floor(random() * 1000000))::int::text, 6, '0');
begin
  if hh is null or public.is_fridge() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.fridge_links (household_id, code_hash, expires_at, attempts, created_by)
    values (hh, encode(sha256(convert_to(code, 'UTF8')), 'hex'), now() + interval '10 minutes', 0, auth.uid())
    on conflict (household_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, created_by = excluded.created_by;
  return code;
end;
$$;

/**
 * On the tablet (signed in anonymously): link to the household whose code this is. Replaces an earlier
 * fridge tablet. A wrong code counts against every open code, and a code dies after 10 wrong tries,
 * so guessing is hopeless (10 tries in a million).
 */
create or replace function public.redeem_fridge_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  l public.fridge_links;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if exists (select 1 from public.members where user_id = me and deleted_at is null) then
    raise exception 'This device is already linked' using errcode = 'P0001';
  end if;
  delete from public.fridge_links where expires_at < now() or attempts >= 10;
  select * into l from public.fridge_links
    where code_hash = encode(sha256(convert_to(trim(coalesce(p_code, '')), 'UTF8')), 'hex') and expires_at > now()
    for update;
  if not found then
    update public.fridge_links set attempts = attempts + 1;
    raise exception 'That code didn''t work. Ask for a new one in Settings → Fridge tablet' using errcode = 'P0001';
  end if;
  -- an earlier fridge tablet is signed out for good
  delete from auth.users where id in (select user_id from public.members where household_id = l.household_id and role = 'fridge');
  delete from public.members where household_id = l.household_id and role = 'fridge';
  insert into public.members (household_id, user_id, display_name, role, color, created_by)
    values (l.household_id, me, 'Fridge', 'fridge', 'brass', me);
  delete from public.fridge_links where household_id = l.household_id;
  return l.household_id;
end;
$$;

/** From a phone: remove the fridge tablet (it's signed out at once). */
create or replace function public.remove_fridge()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare hh uuid := public.my_household_id();
begin
  if hh is null or public.is_fridge() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.fridge_links where household_id = hh;
  delete from auth.users where id in (select user_id from public.members where household_id = hh and role = 'fridge');
  delete from public.members where household_id = hh and role = 'fridge';
end;
$$;
revoke all on function public.create_fridge_code(), public.redeem_fridge_code(text), public.remove_fridge() from public, anon;
grant execute on function public.create_fridge_code(), public.redeem_fridge_code(text), public.remove_fridge() to authenticated;

-- ---------------------------------------------------------------------------
-- who did it (on the fridge, a tap says Harsh or Prerna)
-- ---------------------------------------------------------------------------
/** Someone else in the household for the fridge to credit; null if not given or not valid. */
create or replace function public.credited_member(p_by uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.is_fridge() then
    (select id from public.members where id = p_by and household_id = public.my_household_id() and role <> 'fridge' and deleted_at is null)
  end
$$;

-- chores: log_chore(key, by)
drop function if exists public.log_chore(text);
create or replace function public.log_chore(p_key text, p_by uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household_id();
  me uuid := coalesce(public.credited_member(p_by), public.my_member_id());
  g public.chore_gauges;
  gap numeric;
  next_interval numeric;
  log_id uuid;
begin
  if hh is null then raise exception 'not in a household' using errcode = '42501'; end if;
  perform public.seed_chore_gauges(hh);
  select * into g from public.chore_gauges where household_id = hh and key = p_key for update;
  if not found then raise exception 'unknown chore %', p_key using errcode = '22023'; end if;
  gap := extract(epoch from (now() - g.last_done_at)) / 86400;
  next_interval := g.interval_days;
  -- only learn from a real gap: the first log follows the made-up halfway start, so it doesn't count
  if exists (select 1 from public.chore_gauge_logs where household_id = hh and key = p_key and deleted_at is null)
     and gap >= g.interval_days * 0.25 and gap <= g.interval_days * 2.5 then
    next_interval := greatest(g.base_days * 0.5, least(g.base_days * 2, g.interval_days * 0.7 + gap * 0.3));
  end if;
  insert into public.chore_gauge_logs (household_id, key, done_by, prev_done_at, prev_done_by, prev_interval)
    values (hh, p_key, me, g.last_done_at, g.last_done_by, g.interval_days) returning id into log_id;
  update public.chore_gauges set last_done_at = now(), last_done_by = me, interval_days = round(next_interval, 2), updated_at = now()
    where household_id = hh and key = p_key;
  return log_id;
end;
$$;
revoke all on function public.log_chore(text, uuid) from public, anon;
grant execute on function public.log_chore(text, uuid) to authenticated;

-- tasks: on the fridge, the app sends who finished it in completed_by
create or replace function public.tasks_before()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.completed_at is distinct from old.completed_at then
    new.completed_by := case
      when new.completed_at is null then null
      else coalesce(public.credited_member(new.completed_by), public.my_member_id())
    end;
  end if;
  return new;
end;
$$;
grant update (completed_by) on public.tasks to authenticated;

-- ---------------------------------------------------------------------------
-- invites and leaving: the fridge isn't a person (it doesn't take a place, can't invite, can't inherit)
-- ---------------------------------------------------------------------------
create or replace function public.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_household uuid := public.my_household_id();
  v_token text;
begin
  if v_household is null or public.is_fridge() then raise exception 'You are not in a household' using errcode = 'P0001'; end if;
  if (select count(*) from public.members where household_id = v_household and role <> 'fridge' and deleted_at is null) >= 2 then
    raise exception 'This household already has two members' using errcode = 'P0001';
  end if;
  -- only one live invite at a time
  update public.invites set deleted_at = now()
    where household_id = v_household and used_at is null and deleted_at is null;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.invites (household_id, token_hash, created_by)
    values (v_household, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_uid);
  return v_token;
end;
$$;

create or replace function public.invite_info(p_token text)
returns table (inviter_name text, household_name text, valid boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select m.display_name, h.name, true
  from public.invites i
  join public.households h on h.id = i.household_id
  join public.members m on m.user_id = i.created_by and m.household_id = i.household_id
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and i.used_at is null and i.deleted_at is null and i.expires_at > now()
    and (select count(*) from public.members x where x.household_id = i.household_id and x.role <> 'fridge' and x.deleted_at is null) < 2
$$;

create or replace function public.leave_household()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_member public.members;
begin
  select * into v_member from public.members where user_id = v_uid and deleted_at is null;
  if v_member.id is null or v_member.role = 'fridge' then return; end if;
  delete from public.members where id = v_member.id;
  if not exists (select 1 from public.members where household_id = v_member.household_id and role <> 'fridge') then
    -- the last person left: the fridge tablet goes with the household
    delete from auth.users where id in (select user_id from public.members where household_id = v_member.household_id and role = 'fridge');
    delete from public.households where id = v_member.household_id;
  elsif v_member.role = 'owner' then
    update public.members set role = 'owner' where household_id = v_member.household_id and role <> 'fridge';
  end if;
end;
$$;
