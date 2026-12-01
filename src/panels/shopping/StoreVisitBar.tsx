"use client";

import { useState } from "react";
import { useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { useNow } from "@/lib/lists/useNow";
import { usePeople, addBtn, inputCls, linkBtn } from "../ui";
import { type StoreVisit, activeVisits } from "./ShoppingList";

export function StoreVisitBar({ stores }: { stores: string[] }) {
  const { me, partner, byId } = usePeople();
  const { data: rows } = useRows<StoreVisit>("store_visits");
  const m = useRowMutation<StoreVisit>("store_visits");
  const nowMs = useNow(30_000);
  const [picking, setPicking] = useState(false);
  const [store, setStore] = useState("");
  const active = activeVisits(rows, nowMs);
  const mine = active.find((v) => v.member_id === me?.id);
  const theirs = active.filter((v) => v.member_id !== me?.id);
  const start = (name: string) => {
    if (!me || !name.trim()) return;
    m.insert({ household_id: me.household_id, member_id: me.id, store: name.trim().slice(0, 40) });
    setPicking(false);
    toast(
      `${partner?.display_name ?? "Your partner"} will get a notification that you're at ${name.trim()}`,
    );
  };
  const end = (id: string) => m.update(id, { ended_at: new Date().toISOString() });
  const mins = (v: StoreVisit) =>
    Math.max(1, Math.round((nowMs - Date.parse(v.started_at)) / 60_000));
  return (
    <div className="mb-2">
      {theirs.map((v) => (
        <div
          key={v.id}
          role="status"
          className="mb-1.5 rounded-lg border border-ok-line bg-ok px-3 py-2 text-sm"
        >
          🛒 <b>{byId(v.member_id)?.display_name ?? "Your partner"}</b> is at <b>{v.store}</b> now (
          {mins(v)} min). Add anything you need and it&apos;s sent to them.
        </div>
      ))}
      {mine ? (
        <div className="flex items-center gap-2 rounded-lg border border-ok-line bg-ok px-3 py-2 text-sm">
          <span className="flex-1">
            🛒 You&apos;re at <b>{mine.store}</b>. New items from your partner come to you as
            notifications.
          </span>
          <button
            type="button"
            className="min-h-9 flex-none text-xs font-bold text-teak underline"
            onClick={() => end(mine.id)}
          >
            Done shopping
          </button>
        </div>
      ) : picking ? (
        <form
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-brass bg-card-warm p-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(store);
          }}
        >
          <span className="w-full text-xs font-bold text-ink-2">Which store?</span>
          {stores.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => start(s)}
              className="min-h-9 rounded-full border border-line bg-card px-3 text-xs font-bold text-teak"
            >
              {s}
            </button>
          ))}
          <input
            className={`${inputCls} min-w-32`}
            placeholder="Another store"
            aria-label="Store name"
            maxLength={40}
            value={store}
            onChange={(e) => setStore(e.target.value)}
          />
          <button type="submit" className={addBtn} disabled={!store.trim()}>
            Go
          </button>
          <button type="button" className={linkBtn} onClick={() => setPicking(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setStore("");
            setPicking(true);
          }}
          className="min-h-10 w-full rounded-lg border border-dashed border-ok-line bg-card text-sm font-bold text-leaf"
          aria-describedby="store-hint"
        >
          🛒 I&apos;m at the store
          <span id="store-hint" className="sr-only">
            Tells your partner, and sends you what they add while you shop
          </span>
        </button>
      )}
    </div>
  );
}

/** The nearest scrolling ancestor (the room panel's body). */
