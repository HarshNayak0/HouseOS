"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatQty, scaleQty } from "../../../supabase/functions/_shared/recipe";
import { insertOrUpdate, live, rowsKey, useRowMutation, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { supabaseBrowser } from "@/lib/supabase/browser";
import {
  fmtMinutes,
  type Recipe,
  type RecipeIngredient,
  type RecipeRating,
  type RecipeStep,
} from "@/lib/recipes";
import { type ShoppingItem } from "../ShoppingList";
import { Stars, addBtn, linkBtn, usePeople } from "../ui";
import { Thumb } from "./RecipeBox";

export function RecipeDetail({
  id,
  onEdit,
  onDeleted,
}: {
  id: string;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const { me, partner } = usePeople();
  const { data: rows } = useRows<Recipe>("recipes");
  const { data: ingRows } = useRows<RecipeIngredient>("recipe_ingredients");
  const { data: stepRows } = useRows<RecipeStep>("recipe_steps");
  const { data: ratings } = useRows<RecipeRating>("recipe_ratings");
  const { data: shopping } = useRows<ShoppingItem>("shopping_items");
  const shop = useRowMutation<ShoppingItem>("shopping_items");
  const r = (rows ?? []).find((x) => x.id === id);
  const ings = (ingRows ?? [])
    .filter((i) => i.recipe_id === id)
    .sort((a, b) => a.position - b.position);
  const steps = (stepRows ?? [])
    .filter((s) => s.recipe_id === id)
    .sort((a, b) => a.position - b.position);
  const [servings, setServings] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [myNote, setMyNote] = useState<string | null>(null);
  if (!r) return <p className="text-sm text-ink-2">This recipe was deleted.</p>;
  const base = r.servings ?? null;
  const now = servings ?? base;
  const factor = base && now ? now / base : 1;
  const sel = picked ?? new Set(ings.map((i) => i.id));
  const mine = (ratings ?? []).find((x) => x.recipe_id === id && x.member_id === me?.id);
  const theirs = (ratings ?? []).find((x) => x.recipe_id === id && x.member_id === partner?.id);

  const rate = async (rating: number | null, note?: string) => {
    if (!me) return;
    const row = {
      household_id: r.household_id,
      recipe_id: id,
      member_id: me.id,
      rating,
      note: note ?? mine?.note ?? null,
    };
    await insertOrUpdate("recipe_ratings", row, { recipe_id: id, member_id: me.id }, [
      "rating",
      "note",
    ]).catch((e: Error) => toast(e.message, { tone: "error" }));
    qc.invalidateQueries({ queryKey: rowsKey("recipe_ratings") });
  };

  const addToList = () => {
    if (!me) return;
    const open = new Map(
      live(shopping)
        .filter((s) => !s.checked_at)
        .map((s) => [s.normalized_name, s]),
    );
    const done = new Map(
      live(shopping)
        .filter((s) => s.checked_at)
        .map((s) => [s.normalized_name, s]),
    );
    let added = 0,
      merged = 0;
    for (const i of ings.filter((x) => sel.has(x.id))) {
      const key = i.item.trim().replace(/\s+/g, " ").toLowerCase();
      if (open.has(key)) {
        merged++;
        continue;
      }
      const was = done.get(key);
      if (was) shop.update(was.id, { checked_at: null });
      else
        shop.insert({
          household_id: me.household_id,
          name: i.item.slice(0, 80),
          qty: scaleQty(i.qty, factor),
          unit: i.unit,
          store: "Any store",
          source_recipe_id: r.id,
        } as Partial<ShoppingItem>);
      open.set(key, {} as ShoppingItem);
      added++;
    }
    toast(`Added ${added} to the shopping list${merged ? ` · ${merged} already there` : ""}`);
  };

  const remove = async () => {
    const { error } =
      (await supabaseBrowser()
        ?.from("recipes")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", id)) ?? {};
    if (error) return toast(error.message, { tone: "error" });
    toast(`Deleted “${r.title}”`, {
      action: {
        label: "Undo",
        run: async () => (
          await supabaseBrowser()?.from("recipes").update({ deleted_at: null }).eq("id", id),
          qc.invalidateQueries({ queryKey: rowsKey("recipes") })
        ),
      },
    });
    qc.invalidateQueries({ queryKey: rowsKey("recipes") });
    onDeleted();
  };

  return (
    <article>
      <Thumb path={r.photo_path} className="h-44 w-full rounded-lg" />
      <h3 className="mt-2 mb-0 font-serif text-xl font-semibold">{r.title}</h3>
      <p className="m-0 text-xs text-ink-2">
        {[
          r.prep_min ? `prep ${fmtMinutes(r.prep_min)}` : "",
          r.cook_min ? `cook ${fmtMinutes(r.cook_min)}` : "",
          r.creator,
        ]
          .filter(Boolean)
          .join(" · ")}
        {r.source_url && (
          <>
            {" · "}
            <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="underline">
              source
            </a>
          </>
        )}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="flex items-center gap-1">
          <b className="text-xs">You</b>
          <Stars value={mine?.rating ?? null} onChange={(v) => rate(v)} label="Your rating" />
        </span>
        {partner && (
          <span className="flex items-center gap-1">
            <b className="text-xs">{partner.display_name}</b>
            <Stars value={theirs?.rating ?? null} label={`${partner.display_name}'s rating`} />
          </span>
        )}
      </div>
      {theirs?.note && (
        <p className="m-0 mt-1 text-xs text-ink-2">
          “{theirs.note}” — {partner?.display_name}
        </p>
      )}
      <textarea
        aria-label="Your notes on this recipe"
        placeholder="Your notes (e.g. less chilli next time)"
        rows={2}
        maxLength={1000}
        className="mt-1 w-full rounded-lg border border-line-strong bg-card p-2 text-sm"
        value={myNote ?? mine?.note ?? ""}
        onChange={(e) => setMyNote(e.target.value)}
        onBlur={() =>
          myNote !== null && myNote !== (mine?.note ?? "") && rate(mine?.rating ?? null, myNote)
        }
      />

      <div className="mt-3 flex items-center justify-between">
        <h4 className="m-0 text-[11.5px] font-bold tracking-[0.09em] text-ink-2 uppercase">
          Ingredients
        </h4>
        {base && (
          <span className="flex items-center gap-1 text-sm" role="group" aria-label="Servings">
            <button
              type="button"
              aria-label="Fewer servings"
              className="h-9 w-9 rounded-full border border-line-strong bg-card"
              onClick={() => setServings(Math.max(1, (now ?? 1) - 1))}
            >
              −
            </button>
            <span className="min-w-[78px] text-center">serves {formatQty(now)}</span>
            <button
              type="button"
              aria-label="More servings"
              className="h-9 w-9 rounded-full border border-line-strong bg-card"
              onClick={() => setServings(Math.min(100, (now ?? 1) + 1))}
            >
              +
            </button>
          </span>
        )}
      </div>
      {ings.map((i) => (
        <label
          key={i.id}
          className="flex min-h-10 items-center gap-2 border-b border-dashed border-line text-sm last:border-b-0"
        >
          <input
            type="checkbox"
            checked={sel.has(i.id)}
            onChange={(e) => {
              const n = new Set(sel);
              if (e.target.checked) n.add(i.id);
              else n.delete(i.id);
              setPicked(n);
            }}
            className="h-[18px] w-[18px] flex-none accent-red-oxide"
            aria-label={`Include ${i.item}`}
          />
          <span>
            <b>{[formatQty(scaleQty(i.qty, factor)), i.unit].filter(Boolean).join(" ")}</b> {i.item}
            {i.note && <span className="text-ink-2">, {i.note}</span>}
          </span>
        </label>
      ))}
      {ings.length > 0 && (
        <button
          type="button"
          className={`${addBtn} mt-2 w-full`}
          onClick={addToList}
          disabled={sel.size === 0}
        >
          Add {sel.size} to the shopping list
        </button>
      )}

      <h4 className="mt-4 mb-1 text-[11.5px] font-bold tracking-[0.09em] text-ink-2 uppercase">
        Steps
      </h4>
      <ol className="m-0 list-decimal space-y-1.5 pl-5 text-sm">
        {steps.map((s) => (
          <li key={s.id}>{s.body}</li>
        ))}
      </ol>
      {r.notes && <p className="mt-3 rounded-lg bg-card-warm p-2 text-sm">{r.notes}</p>}
      <div className="mt-4 flex gap-4">
        <button type="button" className={linkBtn} onClick={onEdit}>
          Edit recipe
        </button>
        <button type="button" className={`${linkBtn} text-urgent`} onClick={remove}>
          Delete recipe
        </button>
      </div>
    </article>
  );
}
