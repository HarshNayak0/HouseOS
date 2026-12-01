"use client";

import { useEffect, useState } from "react";
import { isInstagram } from "../../../supabase/functions/_shared/recipe";
import { compressToWebp } from "@/lib/image";
import { callRecipes, type RecipeDraft } from "@/lib/recipes";
import { addBtn } from "../ui";

const STAGES = ["Reading", "Structuring", "Ready for review"];

export function ImportBox({
  initial,
  onDraft,
}: {
  initial?: string;
  onDraft: (d: RecipeDraft, jobId: string, photo?: Blob) => void;
}) {
  const [text, setText] = useState(initial ?? "");
  const [shots, setShots] = useState<{ blob: Blob; url: string }[]>([]);
  const [usePhoto, setUsePhoto] = useState(false);
  const [stage, setStage] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const trimmed = text.trim();
  const onlyUrl = /^https?:\/\/\S+$/.test(trimmed);
  const igOnly = onlyUrl && isInstagram(trimmed) && shots.length === 0;

  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), [shots]);

  const addShots = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const room = 4 - shots.length;
    if (files.length > room) setError("Up to 4 screenshots at a time.");
    const next: { blob: Blob; url: string }[] = [];
    for (const f of [...files].slice(0, room)) {
      try {
        const blob = await compressToWebp(f, 1600, 450_000); // keep text sharp enough to read
        next.push({ blob, url: URL.createObjectURL(blob) });
      } catch {
        setError("Couldn't open one of those images.");
      }
    }
    setShots((cur) => [...cur, ...next]);
  };

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setText(t);
    } catch {
      setError(
        "Your browser didn't allow reading the clipboard. Long-press the box and choose Paste.",
      );
    }
  };
  const run = async () => {
    setError(null);
    setStage(0);
    const timer = setTimeout(() => setStage(1), 1500);
    try {
      const firstUrl = trimmed.match(/https?:\/\/\S+/)?.[0] ?? null;
      let body: Record<string, unknown>;
      if (shots.length) {
        const images = await Promise.all(
          shots.map(async (s) => ({ mime: s.blob.type, data: await blobToBase64(s.blob) })),
        );
        body = { images, caption: onlyUrl ? "" : trimmed, source_url: firstUrl };
      } else body = onlyUrl ? { url: trimmed } : { caption: trimmed, source_url: firstUrl };
      const { draft, job_id } = await callRecipes<{ draft: RecipeDraft; job_id: string }>(
        "import",
        body,
      );
      setStage(2);
      onDraft(draft, job_id, usePhoto && shots[0] ? shots[0].blob : undefined);
    } catch (e) {
      setError((e as Error).message);
      setStage(-1);
    }
    clearTimeout(timer);
  };

  return (
    <div className="space-y-2 text-sm">
      <p className="m-0 text-ink-2">
        Paste a recipe website link, <b>add screenshots</b> of an Instagram post (tap
        &ldquo;more&rdquo; first so the whole caption shows), or paste a caption. Up to 20 imports a
        day.
      </p>
      <textarea
        rows={4}
        className="w-full rounded-lg border border-line-strong bg-card p-2"
        placeholder="https://… or caption text (optional with screenshots)"
        aria-label="Link or caption to import"
        value={text}
        maxLength={10_000}
        onChange={(e) => setText(e.target.value)}
      />
      <div>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line-firm bg-card px-3 font-bold text-teak">
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => (addShots(e.target.files), (e.target.value = ""))}
            disabled={shots.length >= 4}
          />
          📷 Add screenshots {shots.length ? `(${shots.length}/4)` : ""}
        </label>
        {shots.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {shots.map((s, i) => (
              <div key={s.url} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a screenshot */}
                <img
                  src={s.url}
                  alt={`Screenshot ${i + 1}`}
                  className="h-24 w-16 rounded-md border border-line object-cover"
                />
                <button
                  type="button"
                  aria-label={`Remove screenshot ${i + 1}`}
                  onClick={() => setShots(shots.filter((_, k) => k !== i))}
                  className="absolute -top-2 -right-2 h-7 w-7 rounded-full bg-ink text-xs text-white"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        {shots.length > 0 && (
          <label className="mt-1 flex min-h-11 items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={usePhoto}
              onChange={(e) => setUsePhoto(e.target.checked)}
              className="h-[18px] w-[18px] accent-red-oxide"
            />
            Use the first screenshot as the recipe photo
          </label>
        )}
      </div>
      {igOnly && (
        <p className="m-0 rounded-lg border border-callout-line bg-callout p-2 text-xs">
          Instagram links can&apos;t be read directly. Add screenshots of the post (or paste its
          caption); the link will be kept as the source.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="min-h-11 rounded-lg border border-line-strong bg-card px-3 text-sm font-bold"
          onClick={paste}
        >
          Paste
        </button>
        <button
          type="button"
          className={`${addBtn.replace("flex-none", "")} flex-1`}
          disabled={(!trimmed && !shots.length) || igOnly || stage >= 0}
          onClick={run}
        >
          {stage >= 0 ? "Importing…" : "Import"}
        </button>
      </div>
      {stage >= 0 && (
        <ol className="m-0 list-none p-0 text-xs" aria-live="polite">
          {(shots.length
            ? ["Uploading screenshots", "Reading them with Gemini", "Ready for review"]
            : STAGES
          ).map((s, i) => (
            <li
              key={s}
              className={
                i < stage ? "text-leaf" : i === stage ? "font-bold text-ink" : "text-ink-3"
              }
            >
              {i < stage ? "✓" : i === stage ? "•" : "○"} {s}
            </li>
          ))}
        </ol>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm text-urgent">
          {error}
        </p>
      )}
    </div>
  );
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(new Error("Couldn't read the screenshot"));
    r.readAsDataURL(b);
  });
}
