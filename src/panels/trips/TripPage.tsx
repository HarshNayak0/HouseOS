"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FILES_BUCKET, uploadHouseholdFile, useSignedUrl } from "@/lib/files";
import { INSTANCE } from "@/lib/instance";
import { live, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { EXTRAS, TRANSPORTS, seasonGuess, tripLength, type Weather } from "@/lib/packing";
import { torontoDayKey } from "@/lib/time";
import { daysBetween, packedPct } from "@/lib/trips";
import { fetchForecast, weatherIcon } from "@/lib/weather";
import { linkBtn, usePeople } from "../ui";
import { Bookings } from "./Bookings";
import { Budget } from "./Budget";
import { AfterTrip, Packing } from "./Packing";
import { Itinerary } from "./Plan";
import { DoAgain, EditTrip } from "./TripForms";
import { TripCardView } from "./TripsRoom";
import { type Booking, type PackingItem, type Trip, type TripDay, dayLabel } from "./shared";

// ======================================================================
// One trip, one page
// ======================================================================

function useTripWeather(trip: Trip) {
  const today = torontoDayKey(new Date());
  const inRange =
    trip.dest_lat != null &&
    trip.dest_lng != null &&
    daysBetween(today, trip.starts_on) <= 15 &&
    trip.ends_on >= today;
  const q = useQuery({
    queryKey: ["weather", trip.dest_lat, trip.dest_lng, trip.starts_on, trip.ends_on],
    enabled: inRange,
    staleTime: 3 * 3_600_000,
    retry: 1,
    queryFn: () =>
      fetchForecast({ lat: trip.dest_lat!, lng: trip.dest_lng! }, trip.starts_on, trip.ends_on),
  });
  const weather: Weather =
    q.data?.weather ?? seasonGuess(trip.starts_on, trip.dest_lat ?? INSTANCE.lat);
  return { weather, days: q.data?.days ?? [], loading: inRange && q.isLoading };
}

export function TripPage({
  trip,
  onBack,
  onOpen,
}: {
  trip: Trip;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const { me } = usePeople();
  const m = useRowMutation<Trip>("trips");
  const { data: cover } = useSignedUrl(FILES_BUCKET, trip.cover_path);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [again, setAgain] = useState(false);
  const today = torontoDayKey(new Date());
  const wx = useTripWeather(trip);
  const setCover = async (f: File | undefined) => {
    if (!f || !me) return;
    setBusy(true);
    try {
      m.update(trip.id, { cover_path: await uploadHouseholdFile(me.household_id, "trips", f) });
    } catch (e) {
      toast((e as Error).message, { tone: "error" });
    }
    setBusy(false);
  };
  const jump = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <>
      <button type="button" className={linkBtn} onClick={onBack}>
        ← All trips
      </button>
      <div className="relative mb-2 overflow-hidden rounded-lg border border-line bg-card">
        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL to a private photo */}
        {cover && <img src={cover} alt="" className="h-32 w-full object-cover" />}
        <div className="p-2.5">
          {editing ? (
            <EditTrip trip={trip} onDone={() => setEditing(false)} />
          ) : (
            <>
              <TripCardView t={trip} today={today} />
              <p className="m-0 mt-1 flex flex-wrap gap-1">
                {[
                  trip.transport &&
                    `${TRANSPORTS[trip.transport].icon} ${TRANSPORTS[trip.transport].label}`,
                  ...(trip.extras ?? []).map((e) => `${EXTRAS[e].icon} ${EXTRAS[e].label}`),
                ]
                  .filter(Boolean)
                  .map((t) => (
                    <span
                      key={t as string}
                      className="rounded-full bg-sunken px-2 py-px text-[11px] font-bold text-teak"
                    >
                      {t}
                    </span>
                  ))}
              </p>
            </>
          )}
          <div className="flex flex-wrap gap-x-3">
            {!editing && (
              <button type="button" className={linkBtn} onClick={() => setEditing(true)}>
                Edit trip
              </button>
            )}
            <label className={`${linkBtn} flex cursor-pointer items-center`}>
              {busy ? "Uploading…" : cover ? "Change cover photo" : "Add a cover photo"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setCover(e.target.files?.[0])}
              />
            </label>
            <button type="button" className={linkBtn} onClick={() => setAgain((v) => !v)}>
              Do this trip again
            </button>
            <button
              type="button"
              className={`${linkBtn} text-urgent`}
              onClick={() => (m.remove(trip.id, `Removed “${trip.title}”`), onBack())}
            >
              Delete trip
            </button>
          </div>
          {again && (
            <DoAgain
              trip={trip}
              onCancel={() => setAgain(false)}
              onCreated={(id) => (setAgain(false), onOpen(id))}
            />
          )}
        </div>
      </div>

      <nav aria-label="On this page" className="mb-2 flex gap-1.5 overflow-x-auto">
        {[
          ["trip-packing", "Packing"],
          ["trip-plan", "Plan"],
          ["trip-bookings", "Bookings"],
          ["trip-budget", "Budget"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="min-h-9 flex-none rounded-full border border-line bg-card px-3 text-xs font-bold"
            onClick={() => jump(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <NextSteps trip={trip} />
      <WeatherRow trip={trip} wx={wx} />
      {trip.vibe && trip.ends_on < today && <AfterTrip trip={trip} />}
      <div id="trip-packing" className="scroll-mt-2">
        {trip.vibe ? (
          <Packing trip={trip} weather={wx.weather} />
        ) : (
          <p className="text-sm text-ink-2">Edit the trip and pick a vibe to get packing lists.</p>
        )}
      </div>
      <div id="trip-plan" className="scroll-mt-2">
        <Itinerary trip={trip} />
      </div>
      <div id="trip-bookings" className="scroll-mt-2">
        <Bookings trip={trip} />
      </div>
      <div id="trip-budget" className="scroll-mt-2">
        <Budget trip={trip} />
      </div>
    </>
  );
}

/** The one or two things worth doing next, so the trip page answers "what's left?". */
function NextSteps({ trip }: { trip: Trip }) {
  const { data: bookings } = useRows<Booking>("trip_bookings");
  const { data: dayRows } = useRows<TripDay>("trip_days");
  const { data: packing } = useRows<PackingItem>("packing_items");
  const today = torontoDayKey(new Date());
  if (trip.ends_on < today) return null;
  const mine = live(bookings).filter((b) => b.trip_id === trip.id);
  const plan = live(dayRows).filter((d) => d.trip_id === trip.id);
  const pct = packedPct(packing ?? [], trip.id) ?? 0;
  const away = daysBetween(today, trip.starts_on);
  const { nights } = tripLength(trip.starts_on, trip.ends_on);
  const steps: string[] = [];
  if (away <= 3 && pct < 100)
    steps.push(
      `🧳 Packing is ${Math.round(pct)}% done, and you leave ${away <= 0 ? "today" : away === 1 ? "tomorrow" : `in ${away} days`}`,
    );
  if (trip.transport === "fly" && !mine.some((b) => b.kind === "flight"))
    steps.push("✈️ Add your flights (with the confirmation number)");
  if (trip.transport === "train" && !mine.some((b) => b.kind === "train"))
    steps.push("🚆 Add the train tickets");
  if (nights > 0 && !mine.some((b) => b.kind === "hotel"))
    steps.push("🏨 Where are you staying? Add the booking");
  if (!plan.length && nights > 0) steps.push("🗓️ Add a few plans: type “Sat 7pm dinner at …”");
  if (trip.budget_planned == null) steps.push("💰 Set a budget");
  return (
    <div className="mb-3 rounded-lg border border-ok-line bg-ok p-2.5 text-sm">
      <p className="m-0 text-[11px] font-bold tracking-wider text-leaf uppercase">Next</p>
      {steps.length ? (
        steps.slice(0, 2).map((s) => (
          <p key={s} className="m-0 mt-1">
            {s}
          </p>
        ))
      ) : (
        <p className="m-0 mt-1">All set ✨ Enjoy it.</p>
      )}
    </div>
  );
}

function WeatherRow({ trip, wx }: { trip: Trip; wx: ReturnType<typeof useTripWeather> }) {
  const today = torontoDayKey(new Date());
  if (trip.ends_on < today) return null;
  const where = trip.dest_place ?? (trip.destination ? null : INSTANCE.city);
  if (wx.days.length)
    return (
      <div className="mb-3" aria-label="Weather forecast">
        <p className="m-0 mb-1 text-[11px] font-bold tracking-wider text-ink-2 uppercase">
          Forecast{where ? ` · ${where}` : ""}
        </p>
        <div className="flex gap-1.5 overflow-x-auto">
          {wx.days.map((d) => (
            <div
              key={d.day}
              className="min-w-[64px] flex-none rounded-lg border border-line bg-card px-2 py-1.5 text-center text-xs"
            >
              <b className="block">{dayLabel(d.day, { weekday: "short" })}</b>
              <span className="block text-lg" aria-hidden="true">
                {weatherIcon(d.code)}
              </span>
              {d.maxC}° / {d.minC}°
              {d.rain >= 50 && (
                <span className="block text-[10.5px] font-bold text-teak">{d.rain}% rain</span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  return (
    <p className="m-0 mb-3 text-xs text-ink-2">
      {wx.loading
        ? "Checking the weather…"
        : trip.destination && trip.dest_lat == null
          ? `Couldn't find “${trip.destination}” for the weather: packing uses the season. Edit the trip to try another name.`
          : `Packing uses the season for now; the forecast appears 16 days before you go${where ? ` (${where})` : ""}.`}
    </p>
  );
}
