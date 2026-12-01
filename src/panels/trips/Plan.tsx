"use client";

import { useState } from "react";
import { live, trashed, useRowMutation, useRows } from "@/lib/lists/rows";
import { tripDays } from "@/lib/packing";
import { parsePlanText } from "@/lib/planText";
import { formatToronto, torontoToUtc } from "@/lib/time";
import { IconButton, Sec, Trash, TrashIcon, addBtn, inputCls, smallSelect } from "../ui";
import { type Trip, type TripDay, dayLabel } from "./shared";

// ======================================================================
// Plan, bookings, budget
// ======================================================================

export function Itinerary({ trip }: { trip: Trip }) {
  const { data: rows } = useRows<TripDay>("trip_days");
  const m = useRowMutation<TripDay>("trip_days");
  const items = live(rows).filter((d) => d.trip_id === trip.id);
  const days = tripDays(trip.starts_on, trip.ends_on);
  const outside = items.filter(
    (x) => x.day_date < trip.starts_on || x.day_date > days[days.length - 1],
  );
  return (
    <Sec title="Plan">
      <QuickPlan trip={trip} days={days} />
      {days.map((day, i) => {
        const list = items
          .filter((x) => x.day_date === day)
          .sort((a, b) => ((a.at_time ?? "99") < (b.at_time ?? "99") ? -1 : 1));
        return (
          <div key={day} className="mb-2">
            <p className="m-0 text-xs font-bold text-teak">
              Day {i + 1} · {dayLabel(day)}
            </p>
            {list.length === 0 && <p className="m-0 text-xs text-ink-2">Nothing planned</p>}
            {list.map((x) => (
              <div
                key={x.id}
                className="flex items-center gap-2 border-b border-dashed border-line py-1 text-sm"
              >
                <span className="w-12 flex-none text-xs text-ink-2">
                  {x.at_time ? x.at_time.slice(0, 5) : ""}
                </span>
                <span className="flex-1">{x.title}</span>
                <IconButton
                  label={`Delete ${x.title}`}
                  onClick={() => m.remove(x.id, `Removed “${x.title}”`)}
                >
                  <TrashIcon />
                </IconButton>
              </div>
            ))}
          </div>
        );
      })}
      {outside.length > 0 && (
        <div className="mb-3 rounded-lg border border-dashed border-alert-line bg-alert p-2">
          <p className="m-0 text-xs font-bold text-urgent">Not on the trip&apos;s dates any more</p>
          {outside.map((x) => (
            <div key={x.id} className="flex items-center gap-2 py-1 text-sm">
              <span className="flex-1">
                {x.title}{" "}
                <span className="text-[11px] text-ink-2">· was {dayLabel(x.day_date)}</span>
              </span>
              <select
                aria-label={`Move ${x.title} to a day`}
                className={smallSelect}
                value=""
                onChange={(e) => e.target.value && m.update(x.id, { day_date: e.target.value })}
              >
                <option value="">Move to…</option>
                {days.map((d, i) => (
                  <option key={d} value={d}>
                    Day {i + 1} · {dayLabel(d)}
                  </option>
                ))}
              </select>
              <IconButton
                label={`Delete ${x.title}`}
                onClick={() => m.remove(x.id, `Removed “${x.title}”`)}
              >
                <TrashIcon />
              </IconButton>
            </div>
          ))}
        </div>
      )}
      <Trash
        rows={trashed(rows).filter((d) => d.trip_id === trip.id)}
        label={(r) => r.title}
        onRestore={m.restore}
      />
    </Sec>
  );
}

/** One box for the whole plan: "Sat 7pm dinner at The Kitchen". */
function QuickPlan({ trip, days }: { trip: Trip; days: string[] }) {
  const m = useRowMutation<TripDay>("trip_days");
  const [text, setText] = useState("");
  const [dayOverride, setDayOverride] = useState<string | null>(null);
  const parsed = text.trim() ? parsePlanText(text, days) : null;
  const day = dayOverride ?? parsed?.day ?? days[0];
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed?.title) return;
    m.insert({
      household_id: trip.household_id,
      trip_id: trip.id,
      day_date: day,
      at_time: parsed.time,
      title: parsed.title,
    });
    setText("");
    setDayOverride(null);
  };
  return (
    <form onSubmit={submit} className="mb-3">
      <div className="flex gap-1.5">
        <input
          className={inputCls}
          placeholder="e.g. Sat 7pm dinner at The Kitchen"
          aria-label="Add to the plan"
          maxLength={200}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className={addBtn} disabled={!parsed?.title}>
          Add
        </button>
      </div>
      {parsed?.title && (
        <p className="m-0 mt-1 flex flex-wrap items-center gap-1 text-xs text-ink-2">
          →
          <select
            aria-label="Day"
            className="min-h-9 rounded border border-line-strong bg-card px-1 text-xs"
            value={day}
            onChange={(e) => setDayOverride(e.target.value)}
          >
            {days.map((d, i) => (
              <option key={d} value={d}>
                Day {i + 1} · {dayLabel(d)}
              </option>
            ))}
          </select>
          {parsed.time && (
            <b>
              {formatToronto(
                torontoToUtc(
                  ...(day.split("-").map(Number) as [number, number, number]),
                  Number(parsed.time.slice(0, 2)),
                  Number(parsed.time.slice(3)),
                ),
                { hour: "numeric", minute: "2-digit" },
              )}
            </b>
          )}
          <span>· {parsed.title}</span>
        </p>
      )}
    </form>
  );
}
