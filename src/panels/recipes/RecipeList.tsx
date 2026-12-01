"use client";

import { useMemo, useState } from "react";
import { formatQty } from "../../../supabase/functions/_shared/recipe";
import { live, useRows } from "@/lib/lists/rows";
import {
  fmtMinutes,
  totalMinutes,
  type Recipe,
  type RecipeIngredient,
  type RecipeRating,
} from "@/lib/recipes";
import { EmptyState, Stars, inputCls, smallSelect } from "../ui";
import { Thumb } from "./RecipeBox";

export function RecipeList({ onOpen }: { onOpen: (id: string) => void }) {
  const { data: rows, isLoading } = useRows<Recipe>("recipes");
  const { data: ings } = useRows<RecipeIngredient>("recipe_ingredients");
  const { data: ratings } = useRows<RecipeRating>("recipe_ratings");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<"new" | "rating" | "quick">("new");
  const recipes = live(rows);
  const avg = (id: string) => {
    const r = (ratings ?? []).filter((x) => x.recipe_id === id && x.rating);
    return r.length ? r.reduce((s, x) => s + x.rating!, 0) / r.length : null;
  };
  const tags = useMemo(() => [...new Set(recipes.flatMap((r) => r.tags))].sort(), [recipes]);
  const needle = q.trim().toLowerCase();
  const shown = recipes
    .filter((r) => !tag || r.tags.includes(tag))
    .filter(
      (r) =>
        !needle ||
        r.title.toLowerCase().includes(needle) ||
        r.tags.some((t) => t.toLowerCase().includes(needle)) ||
        (ings ?? []).some((i) => i.recipe_id === r.id && i.item.toLowerCase().includes(needle)),
    )
    .sort((a, b) =>
      sort === "rating"
        ? (avg(b.id) ?? 0) - (avg(a.id) ?? 0)
        : sort === "quick"
          ? (totalMinutes(a) ?? 1e9) - (totalMinutes(b) ?? 1e9)
          : a.created_at < b.created_at
            ? 1
            : -1,
    );
  if (!isLoading && recipes.length === 0)
    return (
      <EmptyState
        title="No recipes yet"
        hint="Import one from a recipe website or a pasted Instagram caption, or add your own. Then scale it and send the ingredients to the shopping list."
        example={
          <div className="mt-1 flex gap-2.5 rounded-lg border border-line bg-card p-2">
            <Thumb path={null} className="h-12 w-12 flex-none rounded-lg" />
            <div className="text-sm">
              <b>Kerala vegetable stew</b>
              <div className="text-xs text-ink-2">35 min · serves 4 · ★★★★★</div>
            </div>
          </div>
        }
      />
    );
  return (
    <>
      <div className="flex gap-1.5">
        <input
          className={inputCls}
          placeholder="Search recipes or ingredients…"
          aria-label="Search recipes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className={smallSelect}
          aria-label="Sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
        >
          <option value="new">Newest</option>
          <option value="rating">Top rated</option>
          <option value="quick">Quickest</option>
        </select>
      </div>
      {tags.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1" role="group" aria-label="Filter by tag">
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tag === t}
              onClick={() => setTag(tag === t ? null : t)}
              className={`min-h-8 rounded-full px-2.5 text-[11px] font-bold ${tag === t ? "bg-teak text-white" : "bg-sunken text-teak"}`}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 space-y-2">
        {shown.map((r) => {
          const a = avg(r.id);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onOpen(r.id)}
              className="flex w-full gap-2.5 rounded-lg border border-line bg-card p-2 text-left"
            >
              <Thumb path={r.photo_path} className="h-16 w-16 flex-none rounded-lg" />
              <span className="min-w-0 grow">
                <b className="block truncate text-sm">{r.title}</b>
                <span className="block text-xs text-ink-2">
                  {[
                    fmtMinutes(totalMinutes(r)),
                    r.servings ? `serves ${formatQty(r.servings)}` : "",
                    r.creator,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {a !== null && <Stars value={a} label="Average rating" size="text-xs" />}
                <span className="block">
                  {r.tags.slice(0, 3).map((t) => (
                    <span
                      key={t}
                      className="mr-1 inline-block rounded-full bg-sunken px-2 py-px text-[10px] font-bold text-teak"
                    >
                      {t}
                    </span>
                  ))}
                </span>
              </span>
            </button>
          );
        })}
        {shown.length === 0 && <p className="text-sm text-ink-2">No recipes match.</p>}
      </div>
    </>
  );
}
