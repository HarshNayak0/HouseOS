"use client";

import { useMemo, useRef, useState } from "react";
import { live, trashed, useRowMutation, useRows, type BaseRow } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { celebrate } from "@/lib/feel";
import { useNow } from "@/lib/lists/useNow";
import { dueStaples, type FrequencyRow, normalizeItem } from "@/lib/staples";
import {
  usePeople,
  Basket,
  EmptyState,
  Row,
  Sec,
  Trash,
  addBtn,
  inputCls,
  linkBtn,
  smallSelect,
  smallBtn,
} from "../ui";
import { ItemRow } from "./ItemRow";
import { StoreVisitBar } from "./StoreVisitBar";

export interface ShoppingItem extends BaseRow {
  name: string;
  normalized_name: string;
  qty: number | null;
  unit: string | null;
  store: string;
  checked_at: string | null;
  checked_by: string | null;
}
type Frequent = FrequencyRow;
export interface StoreVisit {
  id: string;
  household_id: string;
  member_id: string;
  store: string;
  started_at: string;
  ended_at: string | null;
}
const VISIT_MS = 2 * 3_600_000;
/** Store visits still going (not ended, under 2 hours old). */
export const activeVisits = (rows: StoreVisit[] | undefined, now: number) =>
  // (a visit just started here has no started_at until the server answers: count it as now)
  (rows ?? []).filter(
    (v) => !v.ended_at && now - (v.started_at ? Date.parse(v.started_at) : now) < VISIT_MS,
  );

const ANY = "Any store";
const NEW_STORE = "__new__";

export function ShoppingList() {
  const { me, isFridge } = usePeople();
  const { data: rows, isLoading } = useRows<ShoppingItem>("shopping_items");
  const { data: freq } = useRows<Frequent & { id: string; deleted_at: null }>("item_frequency");
  const nowMs = useNow();
  const m = useRowMutation<ShoppingItem>("shopping_items");
  const [name, setName] = useState("");
  const [store, setStore] = useState(ANY);
  const [newStore, setNewStore] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const items = live(rows);
  const [bounce, setBounce] = useState(0);
  const basketRef = useRef<HTMLSpanElement>(null);
  const [arrived, setArrived] = useState<string | null>(null);
  const checkItem = (i: ShoppingItem, v: boolean) => {
    m.update(i.id, { checked_at: v ? new Date().toISOString() : null });
    if (v) {
      setArrived(i.id);
      setTimeout(() => setArrived((a) => (a === i.id ? null : a)), 1000);
    }
  };
  // the item has landed in the basket: it bounces (and ticks, and buzzes)
  const landed = () => {
    celebrate("check");
    setBounce((b) => b + 1);
  };
  const open = items.filter((i) => !i.checked_at);
  const checked = items.filter((i) => i.checked_at);
  const stores = useMemo(() => {
    const s = new Set<string>([ANY]);
    (rows ?? []).forEach((r) => s.add(r.store));
    (freq ?? []).forEach((f) => f.last_store && s.add(f.last_store));
    return [...s];
  }, [rows, freq]);
  const groups = useMemo(() => {
    const g = new Map<string, ShoppingItem[]>();
    for (const i of open) g.set(i.store, [...(g.get(i.store) ?? []), i]);
    return [...g.entries()].sort(([a], [b]) =>
      a === ANY ? 1 : b === ANY ? -1 : a.localeCompare(b),
    );
  }, [open]);

  const onList = new Set(open.map((i) => i.normalized_name));
  const q = normalizeItem(name);
  const staples = q ? [] : dueStaples(freq, onList, nowMs);
  const stapleKeys = new Set(staples.map((x) => x.key));
  const suggestions = (freq ?? [])
    .filter(
      (f) =>
        !onList.has(f.normalized_name) &&
        !stapleKeys.has(f.normalized_name) &&
        (q ? f.normalized_name.startsWith(q) && f.normalized_name !== q : true),
    )
    .slice(0, q ? 5 : 6);

  const add = (rawName: string, rawStore?: string | null) => {
    const n = rawName.trim().replace(/\s+/g, " ");
    if (!n || !me) return;
    const key = normalizeItem(n);
    const targetStore = (rawStore ?? (store === NEW_STORE ? newStore.trim() : store)) || ANY;
    const existingOpen = open.find((i) => i.normalized_name === key);
    if (existingOpen) {
      toast(`${existingOpen.name} is already on the list`);
    } else {
      const wasChecked = checked.find((i) => i.normalized_name === key);
      if (wasChecked) m.update(wasChecked.id, { checked_at: null });
      else
        m.insert({
          household_id: me.household_id,
          name: n.slice(0, 80),
          store: targetStore.slice(0, 40),
        });
    }
    setName("");
    if (store === NEW_STORE && newStore.trim()) {
      setStore(newStore.trim());
      setNewStore("");
    }
    inputRef.current?.focus();
  };

  const clearChecked = () => {
    const ids = checked.map((i) => i.id);
    if (!ids.length) return;
    ids.forEach((id) => m.update(id, { deleted_at: new Date().toISOString() }));
    toast(`Cleared ${ids.length} item${ids.length > 1 ? "s" : ""}`, {
      action: { label: "Undo", run: () => ids.forEach((id) => m.update(id, { deleted_at: null })) },
    });
  };

  return (
    <Sec
      title="Shopping list"
      right={<span className="font-normal normal-case tracking-normal">{open.length} to get</span>}
    >
      {/* "I'm at the store" is for phones, not the fridge */}
      {!isFridge && <StoreVisitBar stores={stores.filter((x) => x !== ANY)} />}
      <form
        className="flex flex-wrap gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          add(name);
        }}
      >
        <input
          ref={inputRef}
          className={inputCls}
          placeholder="Add an item…"
          aria-label="Item to add"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        <button type="submit" className={addBtn} disabled={!name.trim()}>
          Add
        </button>
        <div className="flex w-full gap-1.5">
          <select
            aria-label="Store"
            className={`${smallSelect} flex-1`}
            value={store}
            onChange={(e) => setStore(e.target.value)}
          >
            {stores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value={NEW_STORE}>New store…</option>
          </select>
          {store === NEW_STORE && (
            <input
              className={inputCls}
              placeholder="Store name"
              aria-label="New store name"
              value={newStore}
              maxLength={40}
              onChange={(e) => setNewStore(e.target.value)}
            />
          )}
        </div>
      </form>
      {staples.length > 0 && (
        <div
          className="mt-2 rounded-lg border border-callout-line bg-callout p-2"
          aria-label="Probably running low"
        >
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-bold text-callout-ink">Probably running low</span>
            <button
              type="button"
              className={smallBtn}
              onClick={() => {
                staples.forEach((x) => add(x.name, x.store));
                toast(`Added ${staples.length} staple${staples.length > 1 ? "s" : ""}`);
              }}
            >
              Add all
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {staples.map((x) => (
              <button
                key={x.key}
                type="button"
                onClick={() => add(x.name, x.store)}
                title={`Usually every ${x.everyDays} days · last added ${x.sinceDays} days ago`}
                aria-label={`Add ${x.name}: usually every ${x.everyDays} days, last added ${x.sinceDays} days ago`}
                className="min-h-9 rounded-full border border-callout-line bg-card px-3 text-xs font-bold text-teak"
              >
                + {x.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {suggestions.length > 0 && (
        <div
          className="mt-2 flex flex-wrap gap-1.5"
          aria-label={q ? "Suggestions" : "Often bought"}
        >
          {!q && <span className="w-full text-[11px] text-ink-2">Often bought</span>}
          {suggestions.map((s) => (
            <button
              key={s.normalized_name}
              type="button"
              onClick={() => add(s.display_name, s.last_store)}
              className="min-h-9 rounded-full border border-line bg-card px-3 text-xs font-bold text-teak"
            >
              + {s.display_name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-2">
        {!isLoading && open.length === 0 && checked.length === 0 && (
          <EmptyState
            title="Nothing to buy"
            hint="Add what you need and it shows up on both phones instantly. Pick a store to group things."
            example={
              <Row>
                <span className="h-[18px] w-[18px] flex-none rounded border border-line-firm" />
                <span className="grow">
                  Coconut milk <span className="block text-xs text-ink-2">Indian grocery</span>
                </span>
              </Row>
            }
          />
        )}
        {groups.map(([s, list]) => (
          <div key={s}>
            <div className="mt-2 text-xs font-bold text-ink-2">{s}</div>
            {list.map((i) => (
              <ItemRow
                key={i.id}
                item={i}
                basket={() => basketRef.current}
                onLanded={landed}
                onCheck={(v) => checkItem(i, v)}
                onDelete={() => m.remove(i.id, `Removed ${i.name}`)}
                onRename={(n) => m.update(i.id, { name: n })}
              />
            ))}
          </div>
        ))}
        {(checked.length > 0 || open.length > 0) && (
          <div className="mt-3">
            <div className="flex min-h-11 items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-ink-2">
                <span ref={basketRef} className="inline-flex">
                  <Basket bounce={bounce} size={26} />
                </span>
                In the basket ({checked.length})
              </span>
              {checked.length > 0 && (
                <button type="button" className={linkBtn} onClick={clearChecked}>
                  Clear checked
                </button>
              )}
            </div>
            {checked.map((i) => (
              <ItemRow
                key={i.id}
                item={i}
                arrived={i.id === arrived}
                onCheck={(v) => checkItem(i, v)}
                onDelete={() => m.remove(i.id, `Removed ${i.name}`)}
                onRename={(n) => m.update(i.id, { name: n })}
              />
            ))}
          </div>
        )}
        <Trash rows={trashed(rows)} label={(r) => r.name} onRestore={m.restore} />
      </div>
    </Sec>
  );
}
