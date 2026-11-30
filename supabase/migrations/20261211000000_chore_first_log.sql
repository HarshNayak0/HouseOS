-- Chore gauges: the first log of a chore no longer "learns" from the made-up halfway start (which
-- shortened the rhythm, e.g. laundry 7 -> ~6 days on the first tap). Rhythms that learned only from that
-- first log go back to their starting value. Safe to run more than once.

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

grant execute on function public.log_chore(text) to authenticated;

-- a rhythm with at most one log learned only from the made-up start: back to the starting value
update public.chore_gauges g
set interval_days = g.base_days
where (select count(*) from public.chore_gauge_logs l where l.household_id = g.household_id and l.key = g.key and l.deleted_at is null) <= 1
  and g.interval_days <> g.base_days;
