"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { insertOrUpdate, live, rowsKey, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { FILES_BUCKET, uploadHouseholdFile, useSignedUrl } from "@/lib/files";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { formatDay, torontoDayKey } from "@/lib/time";
import { Stars, addBtn, linkBtn, smallSelect, usePeople } from "../ui";
import { useRevealOnOpen } from "./Schedule";
import { type DateIdea, type DateRating, type Memory } from "./shared";

const rate = (householdId: string, memoryId: string, memberId: string, rating: number) =>
  insertOrUpdate(
    "date_ratings",
    { household_id: householdId, memory_id: memoryId, member_id: memberId, rating },
    { memory_id: memoryId, member_id: memberId },
    ["rating"],
  );

export function MemoryForm({
  d,
  onClose,
  onSaved,
}: {
  d: DateIdea;
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const { me } = usePeople();
  const ideas = useRowMutation<DateIdea>("date_ideas");
  const [day, setDay] = useState(() => {
    const today = torontoDayKey(new Date());
    const planned = d.planned_for ? torontoDayKey(d.planned_for) : today;
    return planned < today ? planned : today;
  });
  const [note, setNote] = useState("");
  const [stars, setStars] = useState<number | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!me) return;
    setBusy(true);
    try {
      const photo_path = photo
        ? await uploadHouseholdFile(me.household_id, "memories", photo)
        : null;
      const id = crypto.randomUUID();
      const { error } =
        (await supabaseBrowser()
          ?.from("date_memories")
          .insert({
            id,
            household_id: me.household_id,
            date_idea_id: d.id,
            title: d.title,
            happened_on: day,
            photo_path,
            memory_note: note.trim() || null,
          })) ?? {};
      if (error) throw error;
      if (stars) await rate(me.household_id, id, me.id, stars);
      ideas.update(d.id, { status: "done" });
      qc.invalidateQueries({ queryKey: rowsKey("date_memories") });
      qc.invalidateQueries({ queryKey: rowsKey("date_ratings") });
      toast("Saved to your memories 💛");
      onSaved();
    } catch (e) {
      toast((e as Error).message, { tone: "error" });
    }
    setBusy(false);
  };
  return (
    <div
      ref={useRevealOnOpen()}
      role="dialog"
      aria-label={`Remember ${d.title}`}
      className="mt-3 space-y-2 rounded-lg border border-brass bg-card-warm p-3 text-sm"
    >
      <p className="m-0 font-bold">How was “{d.title}”?</p>
      <input
        type="date"
        aria-label="When"
        className={smallSelect}
        value={day}
        max={torontoDayKey(new Date())}
        onChange={(e) => setDay(e.target.value)}
      />
      <div>
        <Stars value={stars} onChange={setStars} label="Your rating" />
      </div>
      <textarea
        rows={3}
        maxLength={2000}
        className="w-full rounded-lg border border-line-strong bg-card p-2"
        placeholder="A memory to keep…"
        aria-label="Memory note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <label className="flex min-h-11 items-center gap-2 text-xs">
        <span className="font-bold text-ink-2">Photo</span>
        <input
          type="file"
          accept="image/*"
          aria-label="Memory photo"
          onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
        />
      </label>
      <div className="flex gap-2">
        <button type="button" className={addBtn} onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save memory"}
        </button>
        <button type="button" className={linkBtn} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function Memories() {
  const { data: rows } = useRows<Memory>("date_memories");
  const list = live(rows);
  if (!list.length)
    return (
      <p className="text-sm text-ink-2">
        Mark a date as done and it lands here, with a photo and both your ratings.
      </p>
    );
  return (
    <ol className="relative m-0 list-none border-l-2 border-callout-line p-0 pl-4">
      {list.map((mem) => (
        <MemoryItem key={mem.id} mem={mem} />
      ))}
    </ol>
  );
}

function MemoryItem({ mem }: { mem: Memory }) {
  const qc = useQueryClient();
  const { me, partner } = usePeople();
  const { data: ratings } = useRows<DateRating>("date_ratings");
  const { data: url } = useSignedUrl(FILES_BUCKET, mem.photo_path);
  const mine = (ratings ?? []).find((r) => r.memory_id === mem.id && r.member_id === me?.id);
  const theirs = (ratings ?? []).find((r) => r.memory_id === mem.id && r.member_id === partner?.id);
  return (
    <li className="relative mb-4">
      <span
        className="absolute top-1 -left-[23px] h-3 w-3 rounded-full border-2 border-paper bg-brass"
        aria-hidden="true"
      />
      <p className="m-0 text-[11px] font-bold text-ink-2">
        {formatDay(mem.happened_on, { month: "long", day: "numeric", year: "numeric" })}
      </p>
      <p className="m-0 font-serif text-base font-semibold">{mem.title}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- signed URL to a private photo */}
      {url && <img src={url} alt="" className="mt-1 max-h-48 w-full rounded-lg object-cover" />}
      {mem.memory_note && <p className="m-0 mt-1 text-sm">{mem.memory_note}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 text-xs">
        <span className="flex items-center gap-1">
          <b>You</b>
          <Stars
            value={mine?.rating ?? null}
            label="Your rating"
            onChange={async (n) => {
              if (!me) return;
              await rate(me.household_id, mem.id, me.id, n).catch((e) =>
                toast(e.message, { tone: "error" }),
              );
              qc.invalidateQueries({ queryKey: rowsKey("date_ratings") });
            }}
          />
        </span>
        {partner && (
          <span className="flex items-center gap-1">
            <b>{partner.display_name}</b>
            <Stars value={theirs?.rating ?? null} label={`${partner.display_name}'s rating`} />
          </span>
        )}
      </div>
    </li>
  );
}

/** "You're both free": the next openings in both calendars that fit this date (two weeks ahead). */
