"use client";

import { useState } from "react";
import { useRowMutation } from "@/lib/lists/rows";
import { addBtn, inputCls, smallSelect, usePeople, toggleBtn, Chevron } from "../ui";
import { COST, DURATION, type DateIdea } from "./shared";

export function AddIdea() {
  const { me } = usePeople();
  const m = useRowMutation<DateIdea>("date_ideas");
  const [title, setTitle] = useState("");
  const [more, setMore] = useState(false);
  const [cost, setCost] = useState(1);
  const [duration, setDuration] = useState<DateIdea["duration"]>("evening");
  const [location, setLocation] = useState("");
  const [link, setLink] = useState("");
  const [tags, setTags] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !me) return;
    m.insert({
      household_id: me.household_id,
      title: title.trim().slice(0, 120),
      cost,
      duration,
      location: location.trim().slice(0, 200) || null,
      link: /^https?:\/\//.test(link.trim()) ? link.trim() : null,
      tags: tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8),
    });
    setTitle("");
    setLocation("");
    setLink("");
    setTags("");
  };
  return (
    <form onSubmit={submit} className="mb-2">
      <div className="flex gap-1.5">
        <input
          className={inputCls}
          placeholder="Add a date idea…"
          aria-label="New date idea"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit" className={addBtn} disabled={!title.trim()}>
          Add
        </button>
      </div>
      <button
        type="button"
        className={`mt-1.5 ${toggleBtn}`}
        onClick={() => setMore((v) => !v)}
        aria-expanded={more}
      >
        <Chevron />
        Cost, time, place…
      </button>
      {more && (
        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Cost"
            className={smallSelect}
            value={cost}
            onChange={(e) => setCost(Number(e.target.value))}
          >
            {COST.map((c, i) => (
              <option key={c} value={i}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Time needed"
            className={smallSelect}
            value={duration}
            onChange={(e) => setDuration(e.target.value as DateIdea["duration"])}
          >
            {Object.entries(DURATION).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            className={`${inputCls} col-span-2`}
            placeholder="Where (optional)"
            aria-label="Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <input
            className={`${inputCls} col-span-2`}
            placeholder="Link (optional)"
            aria-label="Link"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <input
            className={`${inputCls} col-span-2`}
            placeholder="Tags, e.g. Outdoors, Rainy day"
            aria-label="Tags"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
          />
        </div>
      )}
    </form>
  );
}
