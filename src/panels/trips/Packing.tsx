"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { live, rowsKey, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import {
  LABEL_PRESETS,
  VIBES,
  learnFromEdit,
  learnFromTrip,
  planPackingSync,
  suggestPacking,
  type Vibe,
  type VibeLearning,
  type Weather,
} from "@/lib/packing";
import { supabaseBrowser } from "@/lib/supabase/browser";
import { torontoDayKey } from "@/lib/time";
import { daysBetween, packedPct } from "@/lib/trips";
import { Sec, addBtn, inputCls, linkBtn, smallSelect, usePeople } from "../ui";
import { type PackingItem, type ProfileRow, type Trip, chip } from "./shared";

// ======================================================================
// Packing: one list each, one shared, made from the trip
// ======================================================================

function useMyProfile() {
  const { me } = usePeople();
  const qc = useQueryClient();
  const { data: rows } = useRows<ProfileRow>("packing_profiles");
  const profiles = (rows ?? []) as ProfileRow[];
  const mine = profiles.find((p) => p.member_id === me?.id);
  const save = async (patch: { labels?: ProfileRow["labels"]; vibes?: ProfileRow["vibes"] }) => {
    if (!me) return;
    const sb = supabaseBrowser()!;
    const row = {
      member_id: me.id,
      household_id: me.household_id,
      labels: patch.labels ?? mine?.labels ?? {},
      vibes: patch.vibes ?? mine?.vibes ?? {},
    };
    const { error } = mine
      ? await sb
          .from("packing_profiles")
          .update({ labels: row.labels, vibes: row.vibes })
          .eq("member_id", me.id)
      : await sb.from("packing_profiles").insert(row);
    if (error) toast(error.message, { tone: "error" });
    qc.invalidateQueries({ queryKey: rowsKey("packing_profiles") });
  };
  const learn = (vibe: Vibe, f: (l: VibeLearning) => VibeLearning, msg: string) => {
    save({ vibes: { ...(mine?.vibes ?? {}), [vibe]: f(mine?.vibes?.[vibe] ?? {}) } });
    toast(msg);
  };
  return { profiles, mine, save, learn };
}

/** Keep the trip's suggested items in step with the rules (both phones may do this; the database keeps one of each). */
function usePackingSync(
  trip: Trip,
  items: PackingItem[],
  suggested: ReturnType<typeof suggestPacking>,
  ready: boolean,
) {
  const qc = useQueryClient();
  const running = useRef(false);
  const plan = planPackingSync(suggested, items);
  const signature = JSON.stringify(plan);
  useEffect(() => {
    if (
      !ready ||
      running.current ||
      (!plan.insert.length && !plan.update.length && !plan.remove.length)
    )
      return;
    running.current = true;
    (async () => {
      const sb = supabaseBrowser()!;
      if (plan.insert.length) {
        const rows = plan.insert.map((s) => ({
          household_id: trip.household_id,
          trip_id: trip.id,
          owner_id: s.owner,
          title: s.title,
          qty: s.qty,
          suggested_qty: s.qty,
          rule_key: s.key,
          reason: s.reason,
          category: s.category,
        }));
        const { error } = await sb.from("packing_items").insert(rows);
        // the other phone added some of these at the same moment: add the rest one by one (duplicates are refused)
        if (error?.code === "23505") for (const r of rows) await sb.from("packing_items").insert(r);
      }
      for (const u of plan.update) await sb.from("packing_items").update(u.patch).eq("id", u.id);
      if (plan.remove.length)
        await sb
          .from("packing_items")
          .update({ deleted_at: new Date().toISOString() })
          .in("id", plan.remove);
      await qc.invalidateQueries({ queryKey: rowsKey("packing_items") });
      running.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the plan's content is the dependency
  }, [signature, ready]);
}

export function Packing({ trip, weather }: { trip: Trip; weather: Weather }) {
  const { me, members, byId } = usePeople();
  const { data: rows, isFetched } = useRows<PackingItem>("packing_items");
  const { profiles, mine, save, learn } = useMyProfile();
  const { isFetched: profilesFetched } = useRows<ProfileRow>("packing_profiles");
  const m = useRowMutation<PackingItem>("packing_items");
  const [title, setTitle] = useState("");
  const [owner, setOwner] = useState<string>("me");
  const [why, setWhy] = useState<string | null>(null);
  const items = live(rows).filter((p) => p.trip_id === trip.id);
  const vibe = trip.vibe!;
  const vibeName = VIBES[vibe].label.toLowerCase();
  const people = members.map((p) => p.id);
  const suggested = suggestPacking(
    {
      starts_on: trip.starts_on,
      ends_on: trip.ends_on,
      vibe,
      transport: trip.transport,
      extras: trip.extras ?? [],
    },
    people,
    profiles,
    weather,
  );
  usePackingSync(
    trip,
    (rows ?? []).filter((p) => p.trip_id === trip.id),
    suggested,
    isFetched && profilesFetched && people.length > 0,
  );
  const pct = packedPct(items, trip.id);
  const labels = (memberId: string) => ({
    ...LABEL_PRESETS[2],
    ...profiles.find((p) => p.member_id === memberId)?.labels,
  });

  const setPacked = (p: PackingItem, count: number) =>
    m.update(p.id, { packed_count: count, packed: count >= p.qty });
  const changeQty = (p: PackingItem, qty: number) => {
    const next = Math.max(0, Math.min(30, qty));
    m.update(p.id, {
      qty: next,
      edited: true,
      packed_count: Math.min(p.packed_count, next),
      packed: p.packed_count >= next && next > 0,
    });
    if (p.owner_id !== me?.id || !p.rule_key || p.rule_key.startsWith("custom:")) return;
    const isOutfit = p.rule_key === "outfit_dressy" || p.rule_key === "outfit_casual";
    // the other kind of outfit stays as it is on this trip (learning the new mix mustn't change it under you)
    const sibling =
      isOutfit &&
      items.find(
        (x) =>
          x.owner_id === me?.id &&
          x.rule_key === (p.rule_key === "outfit_dressy" ? "outfit_casual" : "outfit_dressy"),
      );
    if (sibling && !sibling.edited) m.update(sibling.id, { edited: true });
    const outfits = isOutfit
      ? {
          dressy:
            p.rule_key === "outfit_dressy"
              ? next
              : (items.find((x) => x.owner_id === me?.id && x.rule_key === "outfit_dressy")?.qty ??
                0),
          casual:
            p.rule_key === "outfit_casual"
              ? next
              : (items.find((x) => x.owner_id === me?.id && x.rule_key === "outfit_casual")?.qty ??
                0),
        }
      : undefined;
    toast(next === 0 ? `Removed ${p.title}` : `${p.title}: ${next}`, {
      action: {
        label:
          next === 0
            ? `Never on ${vibeName} trips`
            : isOutfit
              ? `Remember this mix for ${vibeName} trips`
              : `Remember for ${vibeName} trips`,
        run: () =>
          learn(
            vibe,
            (l) =>
              learnFromEdit(
                l,
                { rule_key: p.rule_key!, qty: next, suggested_qty: p.suggested_qty ?? p.qty },
                outfits,
              ),
            `Got it: ${vibeName} trips will remember that`,
          ),
      },
      ms: 8000,
    });
  };
  const removeItem = (p: PackingItem) => {
    if (p.rule_key)
      changeQty(p, 0); // a suggestion: hide it (so it isn't suggested again on this trip)
    else m.remove(p.id, `Removed ${p.title}`);
  };
  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim().slice(0, 120);
    if (!t || !me) return;
    const ownerId = owner === "me" ? me.id : owner === "shared" ? null : owner;
    m.insert({
      household_id: trip.household_id,
      trip_id: trip.id,
      owner_id: ownerId,
      title: t,
      qty: 1,
      packed_count: 0,
      packed: false,
    });
    setTitle("");
    if (ownerId === me.id)
      toast(`Added ${t}`, {
        action: {
          label: `Always on ${vibeName} trips`,
          run: () =>
            learn(
              vibe,
              (l) => ({
                ...l,
                add: [...(l.add ?? []).filter((x) => x.toLowerCase() !== t.toLowerCase()), t],
              }),
              `${t} will be on every ${vibeName} trip`,
            ),
        },
        ms: 8000,
      });
  };

  const groups: { id: string | null; name: string; sub?: string }[] = [
    ...members
      .slice()
      .sort((a, b) => (a.id === me?.id ? -1 : b.id === me?.id ? 1 : 0))
      .map((p) => ({
        id: p.id,
        name: p.id === me?.id ? "Your list" : `${p.display_name}'s list`,
        sub: `${labels(p.id).dressy} & ${labels(p.id).casual}`,
      })),
    { id: null, name: "Shared" },
  ];

  return (
    <Sec title={pct === null ? "Packing" : `Packing · ${Math.round(pct)}% packed`}>
      {pct !== null && (
        <div
          className="mb-2 h-2 overflow-hidden rounded-full bg-track"
          role="progressbar"
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Packed"
        >
          <div className="h-full bg-leaf transition-[width]" style={{ width: `${pct}%` }} />
        </div>
      )}
      {me && !mine?.labels?.dressy && (
        <div className="mb-2 rounded-lg border border-callout-line bg-callout p-2.5 text-sm">
          <p className="m-0 font-bold">What should we call your outfits?</p>
          <p className="m-0 text-xs text-ink-2">
            Your list splits day outfits into two kinds; this is just the wording on your list.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {LABEL_PRESETS.map((l) => (
              <button
                key={l.dressy}
                type="button"
                className={chip(false)}
                onClick={() => save({ labels: l })}
              >
                {l.dressy} &amp; {l.casual}
              </button>
            ))}
          </div>
        </div>
      )}
      <form className="mb-2 flex gap-1.5" onSubmit={addItem}>
        <input
          className={inputCls}
          placeholder="Add something…"
          aria-label="Packing item"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <select
          aria-label="Whose list"
          className={`${smallSelect} flex-none`}
          value={owner}
          onChange={(e) => setOwner(e.target.value)}
        >
          <option value="me">Mine</option>
          {members
            .filter((p) => p.id !== me?.id)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_name}&apos;s
              </option>
            ))}
          <option value="shared">Shared</option>
        </select>
      </form>
      {groups.map((g) => {
        const list = items.filter((p) => p.owner_id === g.id && p.qty > 0);
        const hidden = items.filter((p) => p.owner_id === g.id && p.qty === 0);
        if (!list.length && !hidden.length) return null;
        const done = list.filter((p) => p.packed_count >= p.qty).length;
        return (
          <details key={g.id ?? "shared"} open={g.id === me?.id || g.id === null} className="mb-2">
            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[11px] font-bold tracking-wider text-ink-2 uppercase">
              <span className="flex-1">
                {g.name}{" "}
                {g.sub && (
                  <span className="font-normal tracking-normal normal-case">· {g.sub}</span>
                )}
              </span>
              <span className="font-normal tracking-normal normal-case">
                {done}/{list.length}
              </span>
            </summary>
            {list.map((p) => {
              const full = p.packed_count >= p.qty;
              return (
                <div key={p.id} className="border-b border-dashed border-line last:border-b-0">
                  <div className="flex min-h-11 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPacked(p, full ? 0 : p.qty > 1 ? p.packed_count + 1 : 1)}
                      aria-label={
                        full
                          ? p.qty > 1
                            ? `✓ ${p.title} packed, unpack`
                            : `Unpack ${p.title}`
                          : p.qty > 1
                            ? `${p.packed_count}/${p.qty} ${p.title} packed, pack one more`
                            : `Packed ${p.title}`
                      }
                      className={`flex h-8 min-w-8 flex-none items-center justify-center rounded-md border px-1 text-xs font-bold ${full ? "border-leaf bg-leaf text-white" : p.packed_count ? "border-leaf bg-ok text-leaf" : "border-line-firm bg-card"}`}
                    >
                      {full ? "✓" : p.qty > 1 ? `${p.packed_count}/${p.qty}` : ""}
                    </button>
                    <span
                      className={`min-w-0 flex-1 text-sm ${full ? "text-ink-3 line-through" : ""}`}
                    >
                      {p.title}
                      {p.qty > 1 && <span className="text-ink-2"> ×{p.qty}</span>}
                    </span>
                    {p.reason && (
                      <button
                        type="button"
                        className="h-9 w-7 flex-none text-ink-2"
                        aria-label={`Why ${p.title}?`}
                        aria-expanded={why === p.id}
                        onClick={() => setWhy(why === p.id ? null : p.id)}
                      >
                        ⓘ
                      </button>
                    )}
                    <span className="flex flex-none items-center">
                      <button
                        type="button"
                        className="h-9 w-8 text-lg text-teak"
                        aria-label={`One fewer ${p.title}`}
                        onClick={() => (p.qty <= 1 ? removeItem(p) : changeQty(p, p.qty - 1))}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="h-9 w-8 text-lg text-teak"
                        aria-label={`One more ${p.title}`}
                        onClick={() => changeQty(p, p.qty + 1)}
                      >
                        +
                      </button>
                    </span>
                  </div>
                  {why === p.id && (
                    <p className="m-0 pb-1.5 pl-10 text-xs text-ink-2">{p.reason}</p>
                  )}
                </div>
              );
            })}
            {hidden.length > 0 && (
              <p className="m-0 mt-1 text-[11px] text-ink-2">
                Removed:{" "}
                {hidden.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && ", "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => m.update(p.id, { qty: p.suggested_qty || 1, edited: false })}
                      aria-label={`Put back ${p.title}`}
                    >
                      {p.title}
                    </button>
                  </span>
                ))}
              </p>
            )}
            {g.id && g.id !== me?.id && (
              <p className="m-0 mt-1 text-[11px] text-ink-2">
                You can tick off {byId(g.id)?.display_name}&apos;s things too.
              </p>
            )}
          </details>
        );
      })}
      <div className="flex flex-wrap gap-3">
        {me && mine?.labels?.dressy && (
          <button
            type="button"
            className={linkBtn}
            onClick={() =>
              save({
                labels:
                  LABEL_PRESETS[
                    (LABEL_PRESETS.findIndex((l) => l.dressy === mine.labels.dressy) + 1) %
                      LABEL_PRESETS.length
                  ],
              })
            }
          >
            Change your outfit wording
          </button>
        )}
        {items.some((p) => p.packed_count > 0) && (
          <button
            type="button"
            className={linkBtn}
            onClick={() => items.filter((p) => p.packed_count > 0).forEach((p) => setPacked(p, 0))}
          >
            Unpack all
          </button>
        )}
      </div>
    </Sec>
  );
}

/** After the trip: 30 seconds to tell your packing list what you didn't need and what you missed. */
export function AfterTrip({ trip }: { trip: Trip }) {
  const { me } = usePeople();
  const { data: rows } = useRows<PackingItem>("packing_items");
  const { learn } = useMyProfile();
  const tm = useRowMutation<Trip>("trips");
  const [unused, setUnused] = useState<Record<string, number>>({});
  const [wish, setWish] = useState("");
  if (
    !me ||
    (trip.feedback_by ?? []).includes(me.id) ||
    daysBetween(trip.ends_on, torontoDayKey(new Date())) > 21
  )
    return null;
  const mine = live(rows).filter(
    (p) => p.trip_id === trip.id && p.owner_id === me.id && p.rule_key && p.qty > 0,
  );
  const finish = (skip: boolean) => {
    if (!skip)
      learn(
        trip.vibe!,
        (l) =>
          learnFromTrip(
            l,
            mine.map((p) => ({ rule_key: p.rule_key!, count: unused[p.id] ?? 0, qty: p.qty })),
            wish.split(","),
          ),
        `Thanks: your next ${VIBES[trip.vibe!].label.toLowerCase()} trip will pack smarter`,
      );
    tm.update(trip.id, { feedback_by: [...(trip.feedback_by ?? []), me.id] });
  };
  return (
    <div
      className="mb-3 rounded-lg border border-brass bg-card-warm p-3 text-sm"
      role="region"
      aria-label="How did packing go?"
    >
      <p className="m-0 font-bold">How did packing go?</p>
      <p className="m-0 text-xs text-ink-2">
        Tap anything you didn&apos;t use. Your next {VIBES[trip.vibe!].label.toLowerCase()} trip
        learns from it.
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {mine.map((p) => {
          const n = unused[p.id] ?? 0;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={n > 0}
              onClick={() => setUnused({ ...unused, [p.id]: n >= p.qty ? 0 : n + 1 })}
              className={`min-h-9 rounded-full border px-3 text-xs font-bold ${n ? "border-urgent bg-alert text-urgent" : "border-line-strong bg-card"}`}
            >
              {p.title}
              {n > 0 && ` · ${n} unused`}
            </button>
          );
        })}
      </div>
      <input
        className={`${inputCls} mt-2 w-full`}
        placeholder="Wish you'd brought… (comma-separated)"
        aria-label="Wish you'd brought"
        maxLength={300}
        value={wish}
        onChange={(e) => setWish(e.target.value)}
      />
      <div className="mt-2 flex gap-2">
        <button type="button" className={addBtn} onClick={() => finish(false)}>
          Save
        </button>
        <button type="button" className={linkBtn} onClick={() => finish(true)}>
          Skip
        </button>
      </div>
    </div>
  );
}
