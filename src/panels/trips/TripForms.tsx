"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { live, rowsKey, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import {
  EXTRAS,
  TRANSPORTS,
  VIBES,
  tripLength,
  type Extra,
  type Transport,
  type Vibe,
} from "@/lib/packing";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { torontoDayKey } from "@/lib/time";
import { addDays, daysBetween } from "@/lib/trips";
import { findPlace } from "@/lib/weather";
import { addBtn, inputCls, linkBtn, smallSelect, usePeople } from "../ui";
import { type PackingItem, type Trip, type TripDay, type TripIdea, chip } from "./shared";

// ======================================================================
// Planning a trip: one screen
// ======================================================================

function TripOptions({
  vibe,
  setVibe,
  transport,
  setTransport,
  extras,
  setExtras,
}: {
  vibe: Vibe | null;
  setVibe: (v: Vibe) => void;
  transport: Transport | null;
  setTransport: (t: Transport | null) => void;
  extras: Extra[];
  setExtras: (e: Extra[]) => void;
}) {
  return (
    <>
      <fieldset className="m-0 border-0 p-0 pt-1">
        <legend className="mb-2 text-[11px] font-bold tracking-wider text-ink-2 uppercase">
          The vibe
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(VIBES) as Vibe[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={vibe === v}
              onClick={() => setVibe(v)}
              className={`rounded-lg border p-2 text-left ${vibe === v ? "border-teak bg-sunken" : "border-line-strong bg-card"}`}
            >
              <span className="block text-sm font-bold">
                {VIBES[v].icon} {VIBES[v].label}
              </span>
              <span className="block text-[11px] text-ink-2">{VIBES[v].hint}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="m-0 border-0 p-0 pt-1">
        <legend className="mb-2 text-[11px] font-bold tracking-wider text-ink-2 uppercase">
          Getting there
        </legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TRANSPORTS) as Transport[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={transport === t}
              onClick={() => setTransport(transport === t ? null : t)}
              className={chip(transport === t)}
            >
              {TRANSPORTS[t].icon} {TRANSPORTS[t].label}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="m-0 border-0 p-0 pt-1">
        <legend className="mb-2 text-[11px] font-bold tracking-wider text-ink-2 uppercase">
          Any of these? (optional)
        </legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(EXTRAS) as Extra[]).map((e) => {
            const on = extras.includes(e);
            return (
              <button
                key={e}
                type="button"
                aria-pressed={on}
                onClick={() => setExtras(on ? extras.filter((x) => x !== e) : [...extras, e])}
                className={chip(on)}
              >
                {EXTRAS[e].icon} {EXTRAS[e].label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </>
  );
}

/** Look up the destination's coordinates (for the weather) without holding up the save. */
function locate(
  id: string,
  destination: string | null,
  update: (id: string, patch: Partial<Trip>) => void,
) {
  if (!destination?.trim()) return update(id, { dest_lat: null, dest_lng: null, dest_place: null });
  findPlace(destination).then((p) =>
    update(
      id,
      p
        ? { dest_lat: p.lat, dest_lng: p.lng, dest_place: p.label }
        : { dest_lat: null, dest_lng: null, dest_place: null },
    ),
  );
}

export function NewTrip({
  idea,
  onCreated,
  onCancel,
}: {
  idea?: TripIdea;
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  const { me } = usePeople();
  const m = useRowMutation<Trip>("trips");
  const ideas = useRowMutation<TripIdea>("trip_ideas");
  const [title, setTitle] = useState(idea?.title ?? "");
  const [dest, setDest] = useState(idea?.destination ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vibe, setVibe] = useState<Vibe | null>(idea?.vibe ?? null);
  const [transport, setTransport] = useState<Transport | null>(null);
  const [extras, setExtras] = useState<Extra[]>([]);
  const valid = !!title.trim() && !!from && !!to && to >= from && !!vibe;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !me) return;
    const destination = dest.trim().slice(0, 120) || null;
    const id = m.insert({
      household_id: me.household_id,
      title: title.trim().slice(0, 120),
      destination,
      starts_on: from,
      ends_on: to,
      currency: "CAD",
      vibe,
      transport,
      extras,
    });
    locate(id, destination, m.update);
    if (idea) ideas.remove(idea.id, `“${idea.title}” moved to your trips`);
    onCreated(id);
  };
  const { nights } = from && to && to >= from ? tripLength(from, to) : { nights: -1 };
  return (
    <form
      onSubmit={submit}
      className="mb-3 flex flex-col gap-5 rounded-lg border border-brass bg-card-warm p-4"
      aria-label="Plan a trip"
    >
      <div className="grid grid-cols-2 gap-x-2 gap-y-3">
        <input
          className={`${inputCls} col-span-2`}
          placeholder="Trip name, e.g. Muskoka cottage"
          aria-label="Trip name"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          className={`${inputCls} col-span-2`}
          placeholder="Where? (for the weather)"
          aria-label="Destination"
          maxLength={120}
          value={dest}
          onChange={(e) => setDest(e.target.value)}
        />
        <label className="text-[11px] font-bold text-ink-2">
          From
          <input
            type="date"
            className={`${smallSelect} mt-1 w-full`}
            value={from}
            min={torontoDayKey(new Date())}
            onChange={(e) => (
              setFrom(e.target.value),
              (!to || to < e.target.value) && setTo(e.target.value)
            )}
          />
        </label>
        <label className="text-[11px] font-bold text-ink-2">
          To
          <input
            type="date"
            className={`${smallSelect} mt-1 w-full`}
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        {nights >= 0 && (
          <p className="col-span-2 m-0 text-xs text-ink-2">
            {nights ? `${nights + 1} days, ${nights} night${nights > 1 ? "s" : ""}` : "A day trip"}
          </p>
        )}
      </div>
      <TripOptions
        vibe={vibe}
        setVibe={setVibe}
        transport={transport}
        setTransport={setTransport}
        extras={extras}
        setExtras={setExtras}
      />
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="submit" className={addBtn} disabled={!valid}>
          Plan it
        </button>
        <button type="button" className={linkBtn} onClick={onCancel}>
          Cancel
        </button>
        {!vibe && title && from && (
          <span className="text-xs text-ink-2">Pick a vibe to continue</span>
        )}
      </div>
    </form>
  );
}

/** Change a trip: name, place, dates, vibe, transport, extras. Moving the start can move the plan with it. */
export function EditTrip({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const m = useRowMutation<Trip>("trips");
  const days = useRowMutation<TripDay>("trip_days");
  const { data: dayRows } = useRows<TripDay>("trip_days");
  const [title, setTitle] = useState(trip.title);
  const [dest, setDest] = useState(trip.destination ?? "");
  const [from, setFrom] = useState(trip.starts_on);
  const [to, setTo] = useState(trip.ends_on);
  const [vibe, setVibe] = useState<Vibe | null>(trip.vibe);
  const [transport, setTransport] = useState<Transport | null>(trip.transport);
  const [extras, setExtras] = useState<Extra[]>(trip.extras ?? []);
  const [shift, setShift] = useState(true);
  const plan = live(dayRows).filter((d) => d.trip_id === trip.id);
  const delta = from ? daysBetween(trip.starts_on, from) : 0;
  const valid = title.trim() && from && to && to >= from && vibe;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const destination = dest.trim().slice(0, 120) || null;
    m.update(trip.id, {
      title: title.trim().slice(0, 120),
      destination,
      starts_on: from,
      ends_on: to,
      vibe,
      transport,
      extras,
    });
    if (destination !== trip.destination) locate(trip.id, destination, m.update);
    if (delta && shift)
      for (const d of plan) days.update(d.id, { day_date: addDays(d.day_date, delta) });
    toast("Trip updated: the packing lists follow");
    onDone();
  };
  const moveStart = (v: string) => {
    if (v && from && to) setTo(addDays(v, daysBetween(from, to)));
    setFrom(v);
  };
  return (
    <form onSubmit={submit} className="mb-2 flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-x-2 gap-y-3">
        <input
          className={`${inputCls} col-span-2`}
          aria-label="Trip name"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          className={`${inputCls} col-span-2`}
          placeholder="Where? (for the weather)"
          aria-label="Destination"
          maxLength={120}
          value={dest}
          onChange={(e) => setDest(e.target.value)}
        />
        <label className="text-[11px] font-bold text-ink-2">
          From
          <input
            type="date"
            className={`${smallSelect} mt-1 w-full`}
            value={from}
            onChange={(e) => moveStart(e.target.value)}
          />
        </label>
        <label className="text-[11px] font-bold text-ink-2">
          To
          <input
            type="date"
            className={`${smallSelect} mt-1 w-full`}
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        {delta !== 0 && plan.length > 0 && (
          <label className="col-span-2 flex min-h-11 items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={shift}
              onChange={(e) => setShift(e.target.checked)}
              className="h-[18px] w-[18px] accent-red-oxide"
            />
            Move the day-by-day plan {Math.abs(delta)} day{Math.abs(delta) > 1 ? "s" : ""}{" "}
            {delta > 0 ? "later" : "earlier"} too
          </label>
        )}
      </div>
      <TripOptions
        vibe={vibe}
        setVibe={setVibe}
        transport={transport}
        setTransport={setTransport}
        extras={extras}
        setExtras={setExtras}
      />
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="submit" className={addBtn} disabled={!valid}>
          Save
        </button>
        <button type="button" className={linkBtn} onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** "Do this trip again": same place, vibe, plan and your own packing extras, new dates. */
export function DoAgain({
  trip,
  onCreated,
  onCancel,
}: {
  trip: Trip;
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const { data: dayRows } = useRows<TripDay>("trip_days");
  const { data: packRows } = useRows<PackingItem>("packing_items");
  const length = daysBetween(trip.starts_on, trip.ends_on);
  const [from, setFrom] = useState("");
  const go = async () => {
    if (!from) return;
    const id = crypto.randomUUID();
    const sb = supabaseBrowser()!;
    const { error } = await sb.from("trips").insert({
      id,
      household_id: trip.household_id,
      title: trip.title,
      destination: trip.destination,
      starts_on: from,
      ends_on: addDays(from, length),
      currency: trip.currency,
      budget_planned: trip.budget_planned,
      vibe: trip.vibe,
      transport: trip.transport,
      extras: trip.extras,
      dest_lat: trip.dest_lat,
      dest_lng: trip.dest_lng,
      dest_place: trip.dest_place,
    });
    if (error) return toast(error.message, { tone: "error" });
    const shift = daysBetween(trip.starts_on, from);
    const plan = live(dayRows).filter((d) => d.trip_id === trip.id);
    if (plan.length)
      await sb.from("trip_days").insert(
        plan.map((d) => ({
          household_id: trip.household_id,
          trip_id: id,
          day_date: addDays(d.day_date, shift),
          at_time: d.at_time,
          title: d.title,
          notes: d.notes,
        })),
      );
    const own = live(packRows).filter((p) => p.trip_id === trip.id && !p.rule_key && p.qty > 0);
    if (own.length)
      await sb.from("packing_items").insert(
        own.map((p) => ({
          household_id: trip.household_id,
          trip_id: id,
          owner_id: p.owner_id,
          title: p.title,
          qty: p.qty,
          category: p.category,
        })),
      );
    await Promise.all(
      (["trips", "trip_days", "packing_items"] as const).map((t) =>
        qc.invalidateQueries({ queryKey: rowsKey(t) }),
      ),
    );
    toast("Copied, with new dates");
    onCreated(id);
  };
  return (
    <div className="mt-2 flex flex-wrap items-end gap-1.5 rounded-lg border border-brass bg-card-warm p-2.5">
      <label className="text-[11px] font-bold text-ink-2">
        New start date ({length + 1} days, like last time)
        <input
          type="date"
          className={`${smallSelect} block w-full`}
          value={from}
          min={torontoDayKey(new Date())}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <button type="button" className={addBtn} disabled={!from} onClick={go}>
        Copy the trip
      </button>
      <button type="button" className={linkBtn} onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
