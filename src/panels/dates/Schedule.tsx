"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { effectiveReducedMotion } from "@/lib/view-pref";
import { callCalendar, type CachedEvent, type CalendarSource } from "@/lib/calendar";
import { busyFromEvents, findFreeSlots } from "@/lib/freeTime";
import { type Trip } from "../Trips";
import { live, rowsKey, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { addDays, formatToronto, torontoDayKey, torontoToUtc } from "@/lib/time";
import { addBtn, linkBtn, smallSelect, usePeople } from "../ui";
import { type DateIdea, HOURS } from "./shared";

export function useRevealOnOpen() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({
      block: "nearest",
      behavior: effectiveReducedMotion() ? "auto" : "smooth",
    });
  }, []);
  return ref;
}

export function ScheduleSheet({ d, onClose }: { d: DateIdea; onClose: () => void }) {
  const qc = useQueryClient();
  const { me } = usePeople();
  const { data: sources } = useRows<CalendarSource>("calendar_sources");
  const m = useRowMutation<DateIdea>("date_ideas");
  const writable = live(sources).filter(
    (s) => s.visible && ["owner", "writer"].includes(s.access_role),
  );
  const preferred =
    writable.find((s) => s.is_us_calendar) ??
    writable.find((s) => s.member_id === me?.id && s.is_primary) ??
    null;
  const [day, setDay] = useState(() => torontoDayKey(new Date(Date.now() + 2 * 86_400_000)));
  const [time, setTime] = useState("19:00");
  const [toCal, setToCal] = useState(!!preferred);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const [y, mo, dd] = day.split("-").map(Number);
    const [h, mi] = time.split(":").map(Number);
    const start = torontoToUtc(y, mo, dd, h, mi);
    const hours = HOURS[d.duration];
    setBusy(true);
    let eventId: string | null = null;
    if (toCal && preferred) {
      if (d.calendar_event_id && d.calendar_source_id)
        await callCalendar("event", {
          op: "delete",
          source_id: d.calendar_source_id,
          event_id: d.calendar_event_id,
        }).catch(() => {});
      try {
        const r = await callCalendar<{ event_id: string }>("event", {
          op: "create",
          source_id: preferred.id,
          event: {
            summary: `💛 ${d.title}`,
            location: d.location,
            all_day: false,
            start: start.toISOString(),
            end: new Date(start.getTime() + hours * 3_600_000).toISOString(),
          },
        });
        eventId = r.event_id;
        qc.invalidateQueries({ queryKey: rowsKey("calendar_event_cache") });
      } catch (e) {
        toast(`Saved, but couldn't add it to the calendar: ${(e as Error).message}`, {
          tone: "error",
        });
      }
    }
    m.update(d.id, {
      status: "planned",
      planned_for: start.toISOString(),
      calendar_event_id: eventId,
      calendar_source_id: eventId ? preferred!.id : null,
    });
    toast(
      `Planned for ${formatToronto(start, { weekday: "long", hour: "numeric", minute: "2-digit" })}`,
    );
    setBusy(false);
    onClose();
  };
  return (
    <div
      ref={useRevealOnOpen()}
      role="dialog"
      aria-label={`Schedule ${d.title}`}
      className="mt-3 rounded-lg border border-brass bg-card-warm p-3 text-sm"
    >
      <p className="m-0 font-bold">When is “{d.title}”?</p>
      <div className="mt-2 flex gap-1.5">
        <input
          type="date"
          aria-label="Date"
          className={smallSelect}
          value={day}
          min={torontoDayKey(new Date())}
          onChange={(e) => setDay(e.target.value)}
        />
        <input
          type="time"
          aria-label="Time"
          className={smallSelect}
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </div>
      <BothFree
        d={d}
        picked={`${day}T${time}`}
        onPick={(start) => {
          setDay(torontoDayKey(start));
          setTime(formatToronto(start, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
        }}
      />
      {preferred && (
        <label className="mt-1 flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={toCal}
            onChange={(e) => setToCal(e.target.checked)}
            className="h-[18px] w-[18px] accent-red-oxide"
          />
          Add to {preferred.is_us_calendar ? "the Us calendar" : "my Google Calendar"}
        </label>
      )}
      <div className="mt-2 flex gap-2">
        <button type="button" className={addBtn} onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Plan it"}
        </button>
        <button type="button" className={linkBtn} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function BothFree({
  d,
  picked,
  onPick,
}: {
  d: DateIdea;
  picked: string;
  onPick: (start: Date) => void;
}) {
  const { me, partner } = usePeople();
  const { data: sources } = useRows<CalendarSource>("calendar_sources");
  const { data: events } = useRows<CachedEvent>("calendar_event_cache");
  const { data: dates } = useRows<DateIdea>("date_ideas");
  const { data: trips } = useRows<Trip>("trips");
  const [now] = useState(() => Date.now());
  const ours = live(sources).filter((s) => s.visible);
  const connected = new Set(ours.map((s) => s.member_id));
  if (!ours.length)
    return (
      <p className="m-0 mt-2 text-xs text-ink-2">
        Connect your calendars in Settings and Veedu will suggest times you&apos;re both free.
      </p>
    );
  const busy = busyFromEvents(live(events), new Set(ours.map((s) => s.id)));
  // other planned dates count as busy too
  for (const x of live(dates))
    if (x.id !== d.id && x.status === "planned" && x.planned_for)
      busy.push([
        Date.parse(x.planned_for),
        Date.parse(x.planned_for) + HOURS[x.duration] * 3_600_000,
      ]);
  const blocked = new Set<string>();
  for (const t of live(trips))
    for (let day = t.starts_on; day <= t.ends_on; day = addDays(day, 1)) blocked.add(day);
  const slots = findFreeSlots({
    busy,
    blockedDays: blocked,
    from: now + 60 * 60_000,
    durationHours: HOURS[d.duration],
  });
  const missing = [me, partner]
    .filter((p) => p && !connected.has(p.id))
    .map((p) => (p!.id === me?.id ? "your" : `${p!.display_name}'s`));
  return (
    <div className="mt-2" aria-label="Times you're both free">
      <p className="m-0 mb-1 text-xs font-bold text-leaf">
        {missing.length ? "Free in the connected calendars" : "You're both free"}
      </p>
      {slots.length === 0 ? (
        <p className="m-0 text-xs text-ink-2">
          No opening that fits in the next two weeks. Pick a time yourself.
        </p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {slots.map((s) => {
            const key = `${s.day}T${formatToronto(s.start, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
            return (
              <button
                key={s.day}
                type="button"
                aria-pressed={picked === key}
                onClick={() => onPick(s.start)}
                className={`min-h-9 rounded-full border px-3 text-xs font-bold ${picked === key ? "border-leaf bg-leaf text-white" : "border-ok-line bg-card text-leaf"}`}
              >
                {formatToronto(s.start, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </button>
            );
          })}
        </div>
      )}
      {missing.length > 0 && (
        <p className="m-0 mt-1 text-[11px] text-ink-2">
          ({missing.join(" and ")} calendar isn&apos;t connected, so it isn&apos;t checked.)
        </p>
      )}
    </div>
  );
}
