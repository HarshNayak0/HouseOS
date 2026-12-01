"use client";

import { useState } from "react";
import { FILES_BUCKET, uploadHouseholdFile, useSignedUrl } from "@/lib/files";
import { live, trashed, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { formatToronto, torontoToUtc } from "@/lib/time";
import { parseAmount } from "@/lib/trips";
import { IconButton, Sec, Trash, TrashIcon, addBtn, inputCls, linkBtn, smallSelect } from "../ui";
import { type Booking, type BookingKind, KIND_ICON, type Trip, money } from "./shared";

export function Bookings({ trip }: { trip: Trip }) {
  const { data: rows } = useRows<Booking>("trip_bookings");
  const m = useRowMutation<Booking>("trip_bookings");
  const list = live(rows)
    .filter((b) => b.trip_id === trip.id)
    .sort((a, b) => ((a.starts_at ?? "~") < (b.starts_at ?? "~") ? -1 : 1));
  return (
    <Sec title="Bookings">
      <AddBooking trip={trip} />
      {list.length === 0 && (
        <p className="text-sm text-ink-2">
          Flights, places to stay, tickets: keep the confirmation number and the PDF here. On
          Android you can also share a ticket to Veedu from your email.
        </p>
      )}
      {list.map((b) => (
        <BookingCard
          key={b.id}
          b={b}
          trip={trip}
          onDelete={() => m.remove(b.id, `Removed “${b.title}”`)}
        />
      ))}
      <Trash
        rows={trashed(rows).filter((b) => b.trip_id === trip.id)}
        label={(r) => r.title}
        onRestore={m.restore}
      />
    </Sec>
  );
}

function BookingCard({ b, trip, onDelete }: { b: Booking; trip: Trip; onDelete: () => void }) {
  const { data: url } = useSignedUrl(FILES_BUCKET, b.attachment_path);
  return (
    <div className="mb-2 rounded-lg border border-line bg-card p-2.5 text-sm">
      <div className="flex items-start gap-2">
        <span aria-hidden="true">{KIND_ICON[b.kind]}</span>
        <div className="min-w-0 flex-1">
          <b>{b.title}</b>
          {b.starts_at && (
            <p className="m-0 text-xs text-ink-2">
              {formatToronto(b.starts_at, {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </p>
          )}
          {b.confirmation_no && (
            <p className="m-0 mt-0.5 flex items-center gap-2 text-xs">
              Confirmation{" "}
              <code className="rounded bg-sunken px-1.5 py-0.5 font-bold tracking-wider">
                {b.confirmation_no}
              </code>
              <button
                type="button"
                className={linkBtn}
                onClick={() =>
                  navigator.clipboard?.writeText(b.confirmation_no!).then(
                    () => toast("Copied"),
                    () => toast("Couldn't copy", { tone: "error" }),
                  )
                }
              >
                Copy
              </button>
            </p>
          )}
          {b.cost != null && (
            <p className="m-0 text-xs text-ink-2">{money(b.cost, trip.currency)}</p>
          )}
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-bold underline"
            >
              📄 {b.attachment_name ?? "Attachment"}
            </a>
          )}
        </div>
        <IconButton label={`Delete ${b.title}`} onClick={onDelete}>
          <TrashIcon />
        </IconButton>
      </div>
    </div>
  );
}

function AddBooking({ trip }: { trip: Trip }) {
  const m = useRowMutation<Booking>("trip_bookings");
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<BookingKind>(
    trip.transport === "fly" ? "flight" : trip.transport === "train" ? "train" : "hotel",
  );
  const [title, setTitle] = useState("");
  const [conf, setConf] = useState("");
  const [day, setDay] = useState(trip.starts_on);
  const [time, setTime] = useState("");
  const [cost, setCost] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open)
    return (
      <button type="button" className={`${addBtn} mb-2`} onClick={() => setOpen(true)}>
        + Add a booking
      </button>
    );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const attachment_path = file
        ? await uploadHouseholdFile(trip.household_id, "bookings", file)
        : null;
      let starts_at: string | null = null;
      if (day) {
        const [y, mo, d] = day.split("-").map(Number);
        const [h, mi] = (time || "12:00").split(":").map(Number);
        starts_at = torontoToUtc(y, mo, d, h, mi).toISOString();
      }
      m.insert({
        household_id: trip.household_id,
        trip_id: trip.id,
        kind,
        title: title.trim().slice(0, 160),
        confirmation_no: conf.trim().slice(0, 60) || null,
        starts_at,
        cost: parseAmount(cost),
        attachment_path,
        attachment_name: file ? file.name.slice(0, 160) : null,
      });
      setOpen(false);
      setTitle("");
      setConf("");
      setCost("");
      setFile(null);
    } catch (err) {
      toast((err as Error).message, { tone: "error" });
    }
    setBusy(false);
  };
  return (
    <form
      onSubmit={submit}
      className="mb-3 grid grid-cols-2 gap-1.5 rounded-lg border border-brass bg-card-warm p-2.5"
    >
      <select
        aria-label="Type"
        className={smallSelect}
        value={kind}
        onChange={(e) => setKind(e.target.value as BookingKind)}
      >
        {Object.entries(KIND_ICON).map(([k, icon]) => (
          <option key={k} value={k}>
            {icon} {k === "hotel" ? "Place to stay" : k[0].toUpperCase() + k.slice(1)}
          </option>
        ))}
      </select>
      <input
        className={inputCls}
        inputMode="decimal"
        placeholder="Cost"
        aria-label="Cost"
        value={cost}
        onChange={(e) => setCost(e.target.value)}
      />
      <input
        className={`${inputCls} col-span-2`}
        placeholder={kind === "hotel" ? "e.g. Lakeside cabin (Airbnb)" : "e.g. AC 870 to Kochi"}
        aria-label="Booking"
        maxLength={160}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <input
        className={`${inputCls} col-span-2`}
        placeholder="Confirmation number"
        aria-label="Confirmation number"
        maxLength={60}
        autoCapitalize="characters"
        value={conf}
        onChange={(e) => setConf(e.target.value)}
      />
      <input
        type="date"
        aria-label="Date"
        className={smallSelect}
        value={day}
        onChange={(e) => setDay(e.target.value)}
      />
      <input
        type="time"
        aria-label="Time"
        className={smallSelect}
        value={time}
        onChange={(e) => setTime(e.target.value)}
      />
      <label className="col-span-2 flex min-h-11 items-center gap-2 text-xs">
        <span className="font-bold text-ink-2">Ticket / PDF</span>
        <input
          type="file"
          accept="application/pdf,image/*"
          aria-label="Attachment"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>
      <div className="col-span-2 flex gap-2">
        <button type="submit" className={addBtn} disabled={!title.trim() || busy}>
          {busy ? "Saving…" : "Save booking"}
        </button>
        <button type="button" className={linkBtn} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
