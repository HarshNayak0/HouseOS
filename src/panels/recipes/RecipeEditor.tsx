"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatQty } from "../../../supabase/functions/_shared/recipe";
import { rowsKey, useRows } from "@/lib/lists/rows";
import { toast } from "@/lib/lists/toast";
import { uploadRecipePhoto } from "@/lib/files";
import {
  importPhoto,
  saveRecipe,
  type Recipe,
  type RecipeDraft,
  type RecipeIngredient,
  type RecipeInput,
  type RecipeStep,
} from "@/lib/recipes";
import { IconButton, TrashIcon, addBtn, inputCls, smallSelect, usePeople } from "../ui";

interface EditIng {
  key: string;
  qty: string;
  unit: string;
  item: string;
  note: string;
  low: boolean;
}

export function RecipeEditor({
  id,
  draft,
  jobId,
  initialPhoto,
  onSaved,
}: {
  id?: string;
  draft?: RecipeDraft;
  jobId?: string;
  initialPhoto?: Blob;
  onSaved: (id: string) => void;
}) {
  const qc = useQueryClient();
  const { me } = usePeople();
  const { data: rows } = useRows<Recipe>("recipes");
  const { data: ingRows } = useRows<RecipeIngredient>("recipe_ingredients");
  const { data: stepRows } = useRows<RecipeStep>("recipe_steps");
  const existing = id ? (rows ?? []).find((r) => r.id === id) : undefined;
  const [f, setF] = useState(() => {
    const src = existing ?? draft;
    return {
      title: src?.title ?? "",
      servings: src?.servings ? String(src.servings) : "",
      prep: src?.prep_min ? String(src.prep_min) : "",
      cook: src?.cook_min ? String(src.cook_min) : "",
      tags: (src?.tags ?? []).join(", "),
      creator: src?.creator ?? "",
      source: src?.source_url ?? "",
      notes: existing?.notes ?? "",
      photo: existing?.photo_path ?? null,
    };
  });
  const [ings, setIngs] = useState<EditIng[]>(() => {
    const list = existing
      ? (ingRows ?? [])
          .filter((i) => i.recipe_id === id)
          .sort((a, b) => a.position - b.position)
          .map((i) => ({ ...i, confidence: 1 }))
      : (draft?.ingredients ?? []);
    return [
      ...list.map((i) => ({
        key: crypto.randomUUID(),
        qty: i.qty === null ? "" : formatQty(i.qty),
        unit: i.unit ?? "",
        item: i.item,
        note: i.note ?? "",
        low: i.confidence < 0.7,
      })),
      blankIng(),
    ];
  });
  const [steps, setSteps] = useState<string[]>(() => [
    ...(existing
      ? (stepRows ?? [])
          .filter((s) => s.recipe_id === id)
          .sort((a, b) => a.position - b.position)
          .map((s) => s.body)
      : (draft?.steps ?? [])),
    "",
  ]);
  const [busy, setBusy] = useState(false);
  const [photoFile, setPhotoFile] = useState<Blob | null>(initialPhoto ?? null);
  const low = draft?.confidence;

  const parseNum = (s: string) => {
    const t = s.trim();
    if (!t) return null;
    const map: Record<string, number> = {
      "½": 0.5,
      "⅓": 1 / 3,
      "⅔": 2 / 3,
      "¼": 0.25,
      "¾": 0.75,
      "⅛": 0.125,
    };
    const parts = t.split(/\s+/);
    let n = 0;
    for (const p of parts) {
      if (map[p] !== undefined) n += map[p];
      else if (/^\d+\/\d+$/.test(p)) n += Number(p.split("/")[0]) / Number(p.split("/")[1]);
      else if (!isNaN(Number(p))) n += Number(p);
      else return null;
    }
    return n > 0 ? n : null;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.title.trim() || !me) return;
    setBusy(true);
    try {
      let photo = f.photo;
      if (photoFile) photo = await uploadRecipePhoto(me.household_id, photoFile);
      else if (!photo && draft?.image_url)
        photo = await importPhoto(me.household_id, draft.image_url);
      const input: RecipeInput = {
        title: f.title.trim().slice(0, 140),
        photo_path: photo,
        prep_min: f.prep ? Math.round(Number(f.prep)) || null : null,
        cook_min: f.cook ? Math.round(Number(f.cook)) || null : null,
        servings: parseNum(f.servings),
        tags: f.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 12)
          .map((t) => t.slice(0, 30)),
        source_url: /^https?:\/\//.test(f.source.trim()) ? f.source.trim().slice(0, 500) : null,
        creator: f.creator.trim().slice(0, 80) || null,
        notes: f.notes.trim().slice(0, 2000) || null,
        import_job_id: jobId ?? null,
        ingredients: ings
          .filter((i) => i.item.trim())
          .map((i) => ({
            qty: parseNum(i.qty),
            unit: i.unit.trim() || null,
            item: i.item.trim().slice(0, 120),
            note: i.note.trim() || null,
          })),
        steps: steps.map((s) => s.trim()).filter(Boolean),
      };
      const savedId = await saveRecipe(input, id);
      await Promise.all(
        ["recipes", "recipe_ingredients", "recipe_steps"].map((t) =>
          qc.invalidateQueries({ queryKey: rowsKey(t as "recipes") }),
        ),
      );
      toast(id ? "Recipe saved" : "Recipe added");
      onSaved(savedId);
    } catch (err) {
      toast((err as Error).message, { tone: "error" });
    }
    setBusy(false);
  };

  const flag = (v: number | undefined) =>
    v !== undefined && v < 0.7 ? "border-callout-line bg-callout" : "";
  const lowCount = ings.filter((i) => i.low && i.item).length;

  return (
    <form onSubmit={save} className="space-y-2 text-sm">
      {draft && (
        <p className="m-0 rounded-lg border border-callout-line bg-callout p-2 text-xs">
          {draft.method === "json-ld"
            ? "Read from the website's recipe data."
            : draft.method === "gemini"
              ? "Read by Gemini."
              : "Read with simple rules (no AI)."}{" "}
          Check it, then save.
          {lowCount > 0 &&
            ` ${lowCount} ingredient${lowCount > 1 ? "s" : ""} highlighted need a look.`}
        </p>
      )}
      <input
        className={`${inputCls} w-full ${flag(low?.title)}`}
        placeholder="Recipe name"
        aria-label="Recipe name"
        value={f.title}
        maxLength={140}
        onChange={(e) => setF({ ...f, title: e.target.value })}
        required
      />
      <div className="grid grid-cols-3 gap-1.5">
        <label className="text-[11px] font-bold text-ink-2">
          Serves
          <input
            className={`${smallSelect} mt-0.5 w-full ${flag(low?.servings)}`}
            inputMode="decimal"
            value={f.servings}
            onChange={(e) => setF({ ...f, servings: e.target.value })}
          />
        </label>
        <label className="text-[11px] font-bold text-ink-2">
          Prep (min)
          <input
            className={`${smallSelect} mt-0.5 w-full ${flag(low?.times)}`}
            inputMode="numeric"
            value={f.prep}
            onChange={(e) => setF({ ...f, prep: e.target.value })}
          />
        </label>
        <label className="text-[11px] font-bold text-ink-2">
          Cook (min)
          <input
            className={`${smallSelect} mt-0.5 w-full ${flag(low?.times)}`}
            inputMode="numeric"
            value={f.cook}
            onChange={(e) => setF({ ...f, cook: e.target.value })}
          />
        </label>
      </div>
      <input
        className={`${inputCls} w-full`}
        placeholder="Tags, separated by commas"
        aria-label="Tags"
        value={f.tags}
        onChange={(e) => setF({ ...f, tags: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-1.5">
        <input
          className={inputCls}
          placeholder="Creator (e.g. @handle)"
          aria-label="Creator"
          value={f.creator}
          maxLength={80}
          onChange={(e) => setF({ ...f, creator: e.target.value })}
        />
        <input
          className={inputCls}
          placeholder="Source link"
          aria-label="Source link"
          value={f.source}
          onChange={(e) => setF({ ...f, source: e.target.value })}
        />
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <span className="text-xs font-bold text-ink-2">Photo</span>
        <input
          type="file"
          accept="image/*"
          aria-label="Recipe photo"
          onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
          className="text-xs"
        />
      </label>
      {draft?.image_url && !photoFile && !f.photo && (
        <p className="m-0 text-xs text-ink-2">
          The recipe&apos;s photo will be copied in when you save.
        </p>
      )}
      {initialPhoto && photoFile === initialPhoto && (
        <p className="m-0 text-xs text-ink-2">Your first screenshot will be the recipe photo.</p>
      )}

      <h4 className="mt-3 mb-0 text-[11.5px] font-bold tracking-[0.09em] text-ink-2 uppercase">
        Ingredients
      </h4>
      {ings.map((i, n) => (
        <div key={i.key} className="flex items-center gap-1">
          <input
            className={`${smallSelect} w-14 ${i.low ? "border-callout-line bg-callout" : ""}`}
            placeholder={i.low && !i.qty ? "?" : "Qty"}
            aria-label={`Amount for ingredient ${n + 1}`}
            value={i.qty}
            onChange={(e) => setIngs(upd(ings, n, { qty: e.target.value, low: false }))}
          />
          <input
            className={`${smallSelect} w-16`}
            placeholder="Unit"
            aria-label={`Unit for ingredient ${n + 1}`}
            value={i.unit}
            maxLength={20}
            onChange={(e) => setIngs(upd(ings, n, { unit: e.target.value }))}
          />
          <input
            className={`${inputCls} ${i.low ? "border-callout-line bg-callout" : ""}`}
            placeholder="Ingredient"
            aria-label={`Ingredient ${n + 1}`}
            value={i.item}
            maxLength={120}
            onChange={(e) => {
              const next = upd(ings, n, { item: e.target.value, low: false });
              setIngs(n === ings.length - 1 && e.target.value ? [...next, blankIng()] : next);
            }}
          />
          {n < ings.length - 1 && (
            <IconButton
              label={`Remove ingredient ${n + 1}`}
              onClick={() => setIngs(ings.filter((_, k) => k !== n))}
            >
              <TrashIcon />
            </IconButton>
          )}
        </div>
      ))}

      <h4 className="mt-3 mb-0 text-[11.5px] font-bold tracking-[0.09em] text-ink-2 uppercase">
        Steps
      </h4>
      {steps.map((s, n) => (
        <div key={n} className="flex items-start gap-1">
          <span className="mt-2.5 w-5 flex-none text-right text-xs text-ink-2">{n + 1}.</span>
          <textarea
            rows={2}
            className={`min-h-11 w-full rounded-lg border border-line-strong bg-card p-2 ${flag(low?.steps)}`}
            aria-label={`Step ${n + 1}`}
            placeholder={n === steps.length - 1 ? "Add a step…" : ""}
            value={s}
            maxLength={2000}
            onChange={(e) => {
              const next = steps.map((x, k) => (k === n ? e.target.value : x));
              setSteps(n === steps.length - 1 && e.target.value ? [...next, ""] : next);
            }}
          />
        </div>
      ))}
      <textarea
        rows={2}
        className="w-full rounded-lg border border-line-strong bg-card p-2"
        placeholder="Notes"
        aria-label="Recipe notes"
        value={f.notes}
        maxLength={2000}
        onChange={(e) => setF({ ...f, notes: e.target.value })}
      />
      <button type="submit" className={`${addBtn} w-full`} disabled={busy || !f.title.trim()}>
        {busy ? "Saving…" : id ? "Save changes" : "Save recipe"}
      </button>
    </form>
  );
}

const blankIng = (): EditIng => ({
  key: crypto.randomUUID(),
  qty: "",
  unit: "",
  item: "",
  note: "",
  low: false,
});
const upd = (list: EditIng[], n: number, patch: Partial<EditIng>) =>
  list.map((x, k) => (k === n ? { ...x, ...patch } : x));
