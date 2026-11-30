-- Chores as gauges: eight household chores, each with a rhythm that learns from when you actually do
-- them. No schedules, no assignments, no reminders. The old scheduled chores are paused (kept, not
-- deleted), which also stops their reminders and their lines in the morning summary.
-- Safe to run more than once.

create table if not exists public.chore_gauges (
  household_id uuid not null references public.households (id) on delete cascade,
  key text not null check (key in ('laundry', 'dishes', 'trash', 'sheets', 'vacuum', 'mop', 'bathroom', 'fridge')),
  -- the starting rhythm (days) and what it has learned
  base_days numeric(5, 2) not null check (base_days between 0.5 and 60),
  interval_days numeric(5, 2) not null check (interval_days between 0.25 and 120),
  last_done_at timestamptz not null default now(),
  last_done_by uuid references public.members (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (household_id, key)
);

create table if not exists public.chore_gauge_logs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  key text not null,
  done_at timestamptz not null default now(),
  done_by uuid references public.members (id) on delete set null,
  -- what it was before this log (so Undo puts it back exactly)
  prev_done_at timestamptz,
  prev_done_by uuid,
  prev_interval numeric(5, 2),
  deleted_at timestamptz
);
create index if not exists chore_gauge_logs_household_idx on public.chore_gauge_logs (household_id, done_at desc);

alter table public.chore_gauges enable row level security;
alter table public.chore_gauge_logs enable row level security;
drop policy if exists chore_gauges_select on public.chore_gauges;
drop policy if exists chore_gauge_logs_select on public.chore_gauge_logs;
create policy chore_gauges_select on public.chore_gauges for select to authenticated using (household_id = public.my_household_id());
create policy chore_gauge_logs_select on public.chore_gauge_logs for select to authenticated using (household_id = public.my_household_id());
-- changes only through the two functions below
revoke all on public.chore_gauges, public.chore_gauge_logs from anon, authenticated;
grant select on public.chore_gauges, public.chore_gauge_logs to authenticated;
grant all on public.chore_gauges, public.chore_gauge_logs to service_role;

-- the starting rhythms (Harsh's choice)
create or replace function public.chore_base_days(p_key text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case p_key
    when 'laundry' then 7 when 'dishes' then 4 when 'trash' then 5 when 'sheets' then 14
    when 'vacuum' then 14 when 'mop' then 14 when 'bathroom' then 14 when 'fridge' then 14 end::numeric;
$$;

-- a household's eight gauges, starting half-way (so nothing claims to be freshly done on day one)
create or replace function public.seed_chore_gauges(p_household uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.chore_gauges (household_id, key, base_days, interval_days, last_done_at)
  select p_household, k, public.chore_base_days(k), public.chore_base_days(k), now() - make_interval(secs => public.chore_base_days(k) * 43200)
  from unnest(array['laundry', 'dishes', 'trash', 'sheets', 'vacuum', 'mop', 'bathroom', 'fridge']) as k
  on conflict (household_id, key) do nothing;
$$;
revoke all on function public.seed_chore_gauges(uuid) from public, anon, authenticated;

create or replace function public.seed_chore_gauges_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_chore_gauges(new.id);
  return new;
end;
$$;
drop trigger if exists seed_chore_gauges on public.households;
create trigger seed_chore_gauges after insert on public.households for each row execute function public.seed_chore_gauges_trigger();
select public.seed_chore_gauges(id) from public.households;

/**
 * Log a chore as done (from the house, or later an NFC tag). The rhythm learns: it moves 30% of the way
 * towards the real gap since last time, stays between half and double the starting rhythm, and ignores a
 * gap that's unusually short (a double tap) or long (more than 2.5x: away on a trip). The first log of a
 * chore doesn't learn: the gauges start at a made-up halfway point, so there's no real gap yet.
 */
create or replace function public.log_chore(p_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household_id();
  me uuid := public.my_member_id();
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

/** Undo a log (a mis-tap): puts the gauge back exactly as it was, if nothing was logged since. */
create or replace function public.undo_chore_log(p_log uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid := public.my_household_id();
  l public.chore_gauge_logs;
begin
  select * into l from public.chore_gauge_logs where id = p_log and household_id = hh and deleted_at is null;
  if not found then return; end if;
  if exists (select 1 from public.chore_gauge_logs where household_id = hh and key = l.key and deleted_at is null and done_at > l.done_at) then
    return; -- logged again since: leave it
  end if;
  update public.chore_gauge_logs set deleted_at = now() where id = p_log;
  update public.chore_gauges set last_done_at = l.prev_done_at, last_done_by = l.prev_done_by, interval_days = l.prev_interval, updated_at = now()
    where household_id = hh and key = l.key;
end;
$$;
revoke all on function public.log_chore(text), public.undo_chore_log(uuid) from public, anon;
grant execute on function public.log_chore(text), public.undo_chore_log(uuid) to authenticated;

-- undone logs go to the 7-day trash like everything else
create or replace function public.purge_trash()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare t text;
begin
  foreach t in array array['shopping_items','subtasks','tasks','chores','chore_completions','notes','gift_ideas','milestones','recipes',
    'date_ideas','date_memories','trips','trip_days','trip_bookings','trip_expenses','packing_items','packing_templates','trip_ideas',
    'chore_gauge_logs'] loop
    execute format('delete from public.%I where deleted_at < now() - interval ''7 days''', t);
  end loop;
  delete from public.recipe_import_jobs where created_at < now() - interval '60 days';
  delete from public.calendar_event_cache where ends_at < now() - interval '120 days';
  update public.notes set archived_at = now() where expires_at < now() and archived_at is null and deleted_at is null;
  delete from public.activity_log where created_at < now() - interval '90 days';
  delete from public.vault_sessions where hard_expires_at < now() or expires_at < now();
  delete from public.vault_challenges where expires_at < now();
end;
$$;
revoke all on function public.purge_trash() from public, anon, authenticated;

-- the old scheduled chores: paused (no reminders, not in the summary or the dashboard), kept as history
update public.chores set paused = true where not paused;

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['chore_gauges', 'chore_gauge_logs'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
