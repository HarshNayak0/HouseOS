"use client";

import { useState } from "react";
import { live, trashed, useRowMutation, useRows } from "@/lib/lists/rows";
import { VIBES, type Vibe } from "@/lib/packing";
import { IconButton, Sec, Trash, TrashIcon, addBtn, inputCls, linkBtn, usePeople } from "../ui";
import { type TripIdea, chip } from "./shared";

// ======================================================================
// Someday: trip ideas
// ======================================================================

export function Ideas({ onPlan }: { onPlan: (idea: TripIdea) => void }) {
  const { me } = usePeople();
  const { data: rows } = useRows<TripIdea>("trip_ideas");
  const m = useRowMutation<TripIdea>("trip_ideas");
  const [title, setTitle] = useState("");
  const [vibe, setVibe] = useState<Vibe | null>(null);
  const ideas = live(rows);
  return (
    <Sec title="Someday">
      <form
        className="mb-2 space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim() || !me) return;
          m.insert({ household_id: me.household_id, title: title.trim().slice(0, 120), vibe });
          setTitle("");
          setVibe(null);
        }}
      >
        <div className="flex gap-1.5">
          <input
            className={inputCls}
            placeholder="A trip you'd like to take, e.g. Amalfi coast"
            aria-label="Trip idea"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button type="submit" className={addBtn} disabled={!title.trim()}>
            Add
          </button>
        </div>
        {title.trim() && (
          <div className="flex flex-wrap gap-1.5" aria-label="Its vibe (optional)">
            {(Object.keys(VIBES) as Vibe[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vibe === v}
                className={chip(vibe === v)}
                onClick={() => setVibe(vibe === v ? null : v)}
              >
                {VIBES[v].icon} {VIBES[v].label}
              </button>
            ))}
          </div>
        )}
      </form>
      {ideas.length === 0 && (
        <p className="m-0 text-xs text-ink-2">Dream trips live here until they get dates.</p>
      )}
      {ideas.map((i) => (
        <div
          key={i.id}
          className="flex items-center gap-2 border-b border-dashed border-line py-1 text-sm"
        >
          <span className="flex-1">
            {i.vibe && <span aria-hidden="true">{VIBES[i.vibe].icon} </span>}
            {i.title}
          </span>
          <button type="button" className={linkBtn} onClick={() => onPlan(i)}>
            Plan it
          </button>
          <IconButton
            label={`Delete ${i.title}`}
            onClick={() => m.remove(i.id, `Removed “${i.title}”`)}
          >
            <TrashIcon />
          </IconButton>
        </div>
      ))}
      <Trash rows={trashed(rows)} label={(r) => r.title} onRestore={m.restore} />
    </Sec>
  );
}
