"use client";

import { useEffect, useState } from "react";
import { FILES_BUCKET, useSignedUrl } from "@/lib/files";
import { live, trashed, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { VIBES, tripLength } from "@/lib/packing";
import { torontoDayKey } from "@/lib/time";
import { daysBetween, packedPct } from "@/lib/trips";
import { EmptyState, Sec, Trash, addBtn, linkBtn, toggleBtn, Chevron } from "../ui";
import { Ideas } from "./Ideas";
import { NewTrip } from "./TripForms";
import { TripPage } from "./TripPage";
import { type Booking, type PackingItem, type Trip, type TripIdea, chip, dayLabel } from "./shared";

// ======================================================================
// The room: trips, ideas, and anything shared into Veedu
// ======================================================================

export function TripsRoom() {
  const { data: rows, isLoading } = useRows<Trip>("trips");
  const m = useRowMutation<Trip>("trips");
  const [open, setOpen] = useState<string | null>(null);
  const [planning, setPlanning] = useState<{ idea?: TripIdea } | null>(null);
  const today = torontoDayKey(new Date());
  const trips = live(rows);
  const current = trips.find((t) => t.id === open);
  if (current) return <TripPage trip={current} onBack={() => setOpen(null)} onOpen={setOpen} />;
  const upcoming = trips.filter((t) => t.ends_on >= today);
  const past = trips.filter((t) => t.ends_on < today).reverse();
  return (
    <>
      <SharedFiles trips={upcoming.length ? upcoming : trips} />
      <Sec title="Trips">
        {planning ? (
          <NewTrip
            idea={planning.idea}
            onCancel={() => setPlanning(null)}
            onCreated={(id) => {
              setPlanning(null);
              setOpen(id);
            }}
          />
        ) : (
          <button type="button" className={`${addBtn} mb-2 w-full`} onClick={() => setPlanning({})}>
            + Plan a trip
          </button>
        )}
        {!isLoading && trips.length === 0 && !planning && (
          <EmptyState
            title="Plan your first trip"
            hint="Pick the dates and the vibe, and Veedu makes the packing list for each of you, checks the weather, and keeps the plan, bookings and budget on one page. The boat lantern lights up when a trip is a month away."
          />
        )}
        {upcoming.map((t) => (
          <TripCard key={t.id} t={t} today={today} onOpen={() => setOpen(t.id)} />
        ))}
        {past.length > 0 && (
          <details className="group mt-3">
            <summary className={`${toggleBtn} list-none [&::-webkit-details-marker]:hidden`}>
              <Chevron />
              Past trips ({past.length})
            </summary>
            {past.map((t) => (
              <TripCard key={t.id} t={t} today={today} onOpen={() => setOpen(t.id)} />
            ))}
          </details>
        )}
        <Trash rows={trashed(rows)} label={(r) => r.title} onRestore={m.restore} />
      </Sec>
      <Ideas onPlan={(idea) => setPlanning({ idea })} />
    </>
  );
}

/** "Share → Veedu" a ticket or screenshot: pick the trip it belongs to. */
function SharedFiles({ trips }: { trips: Trip[] }) {
  const m = useRowMutation<Booking>("trip_bookings");
  const [files, setFiles] = useState<{ path: string; name: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const raw = q.get("shared");
    const err = q.get("shared_error");
    if (!raw && !err) return;
    try {
      const parsed = raw ? (JSON.parse(raw) as { path: string; name: string }[]) : [];
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the share redirect
      setFiles(
        parsed
          .filter(
            (f) =>
              typeof f.path === "string" &&
              /^[0-9a-f-]{36}\/bookings\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/.test(f.path),
          )
          .slice(0, 5),
      );
    } catch {
      setFiles([]);
    }
    setError(err);
    history.replaceState(null, "", location.pathname);
  }, []);
  if (!files?.length && !error) return null;
  const today = torontoDayKey(new Date());
  // the trip that's on now, else the next one
  const sorted = [...trips].sort(
    (a, b) =>
      (a.ends_on < today ? 1 : 0) - (b.ends_on < today ? 1 : 0) ||
      (a.starts_on < b.starts_on ? -1 : 1),
  );
  const attach = (t: Trip) => {
    for (const f of files ?? [])
      m.insert({
        household_id: t.household_id,
        trip_id: t.id,
        kind: "other",
        title: f.name.replace(/\.[a-z0-9]+$/i, ""),
        attachment_path: f.path,
        attachment_name: f.name,
      });
    toast(`Attached to “${t.title}”`);
    setFiles(null);
    setError(null);
  };
  return (
    <div role="status" className="mb-3 rounded-lg border border-brass bg-card-warm p-3 text-sm">
      {error && <p className="m-0 mb-1 text-urgent">{error}</p>}
      {files && files.length > 0 && (
        <>
          <p className="m-0 font-bold">
            📎 {files.length === 1 ? files[0].name : `${files.length} files`} — which trip is it
            for?
          </p>
          {sorted.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {sorted.slice(0, 6).map((t) => (
                <button key={t.id} type="button" className={chip(false)} onClick={() => attach(t)}>
                  {t.vibe ? VIBES[t.vibe].icon : "🧳"} {t.title}
                </button>
              ))}
            </div>
          ) : (
            <p className="m-0 mt-1 text-ink-2">Plan the trip first, then share the file again.</p>
          )}
        </>
      )}
      <button
        type="button"
        className={`mt-2 ${linkBtn}`}
        onClick={() => (setFiles(null), setError(null))}
      >
        Dismiss
      </button>
    </div>
  );
}

export function TripCardView({
  t,
  today,
  pct,
}: {
  t: Pick<Trip, "title" | "destination" | "starts_on" | "ends_on" | "vibe" | "dest_place">;
  today: string;
  pct?: number | null;
}) {
  const away = daysBetween(today, t.starts_on);
  const when =
    away > 1
      ? `in ${away} days`
      : away === 1
        ? "tomorrow"
        : t.ends_on >= today
          ? "happening now 🌴"
          : "";
  const { nights } = tripLength(t.starts_on, t.ends_on);
  return (
    <>
      <b className="font-serif text-base">
        {t.vibe && <span aria-hidden="true">{VIBES[t.vibe].icon} </span>}
        {t.title}
      </b>
      <p className="m-0 text-xs text-ink-2">
        {[
          t.dest_place ?? t.destination,
          `${dayLabel(t.starts_on, { month: "short", day: "numeric" })} – ${dayLabel(t.ends_on, { month: "short", day: "numeric", year: "numeric" })}`,
          nights ? `${nights} night${nights > 1 ? "s" : ""}` : "day trip",
          when,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {pct != null && (
        <div
          className="mt-1 h-1.5 overflow-hidden rounded-full bg-track"
          role="img"
          aria-label={`${Math.round(pct)}% packed`}
        >
          <div className="h-full bg-leaf" style={{ width: `${pct}%` }} />
        </div>
      )}
    </>
  );
}

function TripCard({ t, today, onOpen }: { t: Trip; today: string; onOpen: () => void }) {
  const { data: packing } = useRows<PackingItem>("packing_items");
  const { data: cover } = useSignedUrl(FILES_BUCKET, t.cover_path);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="mb-2 block w-full overflow-hidden rounded-lg border border-line bg-card text-left"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- signed URL to a private photo */}
      {cover && <img src={cover} alt="" className="h-24 w-full object-cover" />}
      <div className="p-2.5">
        <TripCardView t={t} today={today} pct={packedPct(packing ?? [], t.id)} />
      </div>
    </button>
  );
}
